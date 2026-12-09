(() => {
  const E = globalThis.RadarEligibility, V = globalThis.RadarValuation, P = globalThis.RadarPlanning;

  function runRadar(raw) {
    const snapshot = E.parseSnapshot(raw);
    const { ledger, counts, families } = E.reconcile(snapshot, globalThis.RadarSources);
    const bySlug = new Map(snapshot.protocols.map(p => [p.slug, p]));
    const decisions = new Map(ledger.map(row => [row.slug, row]));
    const candidates = ledger.filter(row => row.ranked).map(row => bySlug.get(row.slug));
    const training = E.trainingRows(snapshot, true);
    const broader = E.trainingRows(snapshot, false);
    const validation = V.validateModels(training, families);
    const broaderValidation = V.validateModels(broader, families, false);
    const rows = V.valueBoard(candidates, training, validation, families).map((v, i) => {
      const p = bySlug.get(v.slug), d = decisions.get(p.slug), plan = P.buildPlan(p, d, v);
      return { slug: p.slug, name: p.name, rank: i + 1, implied_value_usd: v.value, farm_steps: plan.steps,
        category: p.category, chains: p.chains, tvl_usd: p.tvl, change_7d: p.change, listed_at: p.listed,
        tracking_days: p.age, watch: d.watch, flags: d.flags, eligibility: d.state, reason: d.reason,
        ...v, plan };
    });
    const missing = Object.fromEntries(['cap', 'gecko', 'symbol', 'listed', 'change'].map(field =>
      [field, snapshot.protocols.filter(p => p[field] === null).length]));
    return { date: snapshot.date, source: snapshot.source, floor: snapshot.floor, total: ledger.length,
      watchlist: snapshot.watchlist, counts, missing, rows, ledger, validation, broaderValidation,
      removedComparables: broader.filter(p => !training.some(t => t.gecko === p.gecko)).map(p => p.slug),
      bootstrap: { trials: V.BOOTSTRAPS, seed: V.BOOTSTRAP_SEED } };
  }

  function boardProjection(board) {
    return board.rows.map(r => [r.slug, r.rank, r.implied_value_usd, r.tvl_usd, r.change_7d, r.tracking_days, r.watch]);
  }
  function ledgerProjection(report) {
    return report.ledger.map(l => [l.slug, l.state, l.ranked, l.watch, l.flags]);
  }
  function verifyProjection(report, expected) {
    if (!expected) throw new Error('Missing build projection.');
    const actual = boardProjection(report), ledger = ledgerProjection(report);
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const differences = [];
    if (actual.length !== expected.board.length) differences.push('Ranked count differs');
    if (ledger.length !== expected.ledger.length) differences.push('Snapshot count differs');
    actual.forEach((r, i) => { if (!same(r, expected.board[i])) differences.push('Board: ' + r[0]); });
    ledger.forEach((r, i) => { if (!same(r, expected.ledger[i])) differences.push('Ledger: ' + r[0]); });
    if (!same(report.counts, expected.counts)) differences.push('State totals differ');
    const watch = report.rows.filter(r => r.watch).map(r => r.slug).sort(E.order);
    if (!same(watch, report.watchlist) || !same(watch, expected.watchlist)) differences.push('Watchlist differs');
    return { ok: differences.length === 0, differences };
  }
  globalThis.TokenRadar = { runRadar, boardProjection, ledgerProjection, verifyProjection };
})();
