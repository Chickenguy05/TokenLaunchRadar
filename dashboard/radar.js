(() => {
  const E = globalThis.RadarEligibility, V = globalThis.RadarValuation, P = globalThis.RadarPlanning;

  // Canonical encoding makes comparisons independent of object insertion order.
  function canonical(value) {
    // V8 versions can differ at the last floating-point bit of exp/log.
    // Board integers are also compared exactly in boardProjection.
    if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(Number(value.toPrecision(12)));
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
    return '{' + Object.keys(value).filter(key => value[key] !== undefined).sort()
      .map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  }

  // A compact deterministic change detector, not a security/authenticity signature.
  // SHA-256 over the actual artifacts is recorded separately in manifest.json.
  function fingerprint(value) {
    const text = canonical(value);
    let a = 2166136261, b = 5381;
    for (let i = 0; i < text.length; i++) {
      a = Math.imul(a ^ text.charCodeAt(i), 16777619);
      b = Math.imul(b, 33) ^ text.charCodeAt(i);
    }
    return [a, b].map(n => (n >>> 0).toString(16).padStart(8, '0')).join('');
  }

  function contentProjection(report) {
    return {
      version: 1,
      rows: report.rows.map(row => {
        const { plan, ...rest } = row;
        const { steps, ...summary } = plan;
        return [row.slug, fingerprint({ ...rest, plan: summary })];
      }),
      ledger: report.ledger.map(row => [row.slug, fingerprint(row)]),
      analysis: fingerprint({ date: report.date, source: report.source, floor: report.floor,
        total: report.total, missing: report.missing, validation: report.validation,
        broaderValidation: report.broaderValidation, bootstrap: report.bootstrap,
        removedComparables: report.removedComparables, evidence: report.evidence })
    };
  }

  function evidenceIndex(snapshot, ledger, training) {
    const clean = new Set(training.map(p => p.slug));
    const raw = new Map(snapshot.protocols.map(p => [p.slug, p]));
    const records = ledger.map(item => {
      const p = raw.get(item.slug), source = globalThis.RadarSources[p.slug];
      const gaps = [p.cap === null && 'market cap', p.change === null && '7d movement',
        p.age === null && 'tracking date', !p.chains.length && 'deployment network',
        !source && 'reviewed primary material'].filter(Boolean);
      return { slug: p.slug, family: item.family, training: clean.has(p.slug),
        origin: source ? 'Reviewed product material + sealed snapshot' : 'Sealed snapshot only',
        gaps, source: source ? { url: source.url, network: source.network ?? null,
          scope: source.scope ?? null } : null,
        // The distinction remains explicit even when documentation is available.
        campaign: 'Unknown: no campaign eligibility or reward is established by this snapshot',
        basis: item.watch && item.state !== 'Candidate' ? 'Required watchlist inclusion with scope conflict'
          : item.ranked ? 'Candidate under snapshot screening' : 'Excluded under snapshot screening' };
    });
    return { records, reviewed: records.filter(r => r.source).length,
      rankedReviewed: records.filter(r => r.source && ledger.find(l => l.slug === r.slug).ranked).length,
      training: training.map(p => ({ slug: p.slug, token: p.gecko, family: ledger.find(l => l.slug === p.slug).family })),
      limits: ['Snapshot silence does not prove a future token launch.',
        'Product documentation supports scope and research actions, not reward eligibility.',
        'Resampled rank bands measure model stability, not launch probability.',
        'Held-out tests measure transfer across priced tokens in one snapshot.'] };
  }

  function runRadar(raw) {
    const snapshot = E.parseSnapshot(raw);
    const { ledger, counts, families } = E.reconcile(snapshot, globalThis.RadarSources);
    const bySlug = new Map(snapshot.protocols.map(p => [p.slug, p]));
    const decisions = new Map(ledger.map(row => [row.slug, row]));
    const candidates = ledger.filter(row => row.ranked).map(row => bySlug.get(row.slug));
    const training = E.trainingRows(snapshot, true), broader = E.trainingRows(snapshot, false);
    const validation = V.validateModels(training, families);
    const broaderValidation = V.validateModels(broader, families, false);
    const rows = V.valueBoard(candidates, training, validation, families).map((v, i) => {
      const p = bySlug.get(v.slug), decision = decisions.get(p.slug);
      const plan = P.buildPlan(p, decision, v);
      return { slug: p.slug, name: p.name, rank: i + 1, implied_value_usd: v.value,
        farm_steps: plan.steps, category: p.category, chains: p.chains, tvl_usd: p.tvl,
        change_7d: p.change, listed_at: p.listed, tracking_days: p.age, watch: decision.watch,
        flags: decision.flags, eligibility: decision.state, reason: decision.reason, ...v, plan };
    });
    const missing = Object.fromEntries(['cap', 'gecko', 'symbol', 'listed', 'change'].map(field =>
      [field, snapshot.protocols.filter(p => p[field] === null).length]));
    return { date: snapshot.date, source: snapshot.source, floor: snapshot.floor, total: ledger.length,
      watchlist: snapshot.watchlist, counts, missing, rows, ledger, validation, broaderValidation,
      evidence: evidenceIndex(snapshot, ledger, training),
      removedComparables: broader.filter(p => !training.some(t => t.gecko === p.gecko)).map(p => p.slug),
      bootstrap: { trials: V.BOOTSTRAPS, seed: V.BOOTSTRAP_SEED } };
  }

  function boardProjection(board) {
    return board.rows.map(r => [r.slug, r.rank, r.implied_value_usd, r.tvl_usd, r.change_7d, r.tracking_days, r.watch]);
  }
  function ledgerProjection(report) {
    return report.ledger.map(l => [l.slug, l.state, l.ranked, l.watch, l.flags]);
  }

  function compareRows(actual, expected, label, differences) {
    if (!Array.isArray(expected)) {
      differences.push(label + ': missing or malformed projection');
      return;
    }
    if (actual.length !== expected.length) differences.push(label + ': count differs');
    const length = Math.max(actual.length, expected.length);
    for (let i = 0; i < length; i++) {
      if (canonical(actual[i] ?? null) !== canonical(expected[i] ?? null)) {
        differences.push(label + ': ' + (actual[i]?.[0] ?? expected[i]?.[0] ?? i));
      }
    }
  }

  function verifyProjection(report, expected) {
    const differences = [];
    if (!expected || typeof expected !== 'object') return { ok: false, differences: ['Missing build projection'] };
    compareRows(boardProjection(report), expected.board, 'Board', differences);
    compareRows(ledgerProjection(report), expected.ledger, 'Ledger', differences);
    if (canonical(report.counts) !== canonical(expected.counts)) differences.push('State totals differ');
    const watch = report.rows.filter(row => row.watch).map(row => row.slug).sort(E.order);
    if (canonical(watch) !== canonical(report.watchlist) || canonical(watch) !== canonical(expected.watchlist)) {
      differences.push('Watchlist differs');
    }
    // Legacy compact projections remain readable by existing consumers. New builds
    // always supply content so all displayed facts and explanations are checked.
    if (expected.content !== undefined) {
      const actual = contentProjection(report), content = expected.content;
      if (!content || content.version !== 1) differences.push('Unsupported content projection');
      else {
        compareRows(actual.rows, content.rows, 'Content', differences);
        compareRows(actual.ledger, content.ledger, 'Ledger content', differences);
        if (actual.analysis !== content.analysis) differences.push('Analysis or evidence differs');
      }
    }
    return { ok: differences.length === 0, differences };
  }

  globalThis.TokenRadar = { runRadar, boardProjection, ledgerProjection, verifyProjection,
    contentProjection, canonical, fingerprint };
})();
