(() => {
  const main = document.querySelector('#main'), status = document.querySelector('#verification');
  const { scenarioDefaults, scenarioValue } = globalThis.RadarPlanning;
  const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
  const compact = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 2 });
  const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
  const $ = n => n == null ? '—' : compact.format(n);
  const money = n => n == null ? '—' : usd.format(n);
  const pct = n => n == null ? '—' : (n * 100).toFixed(1) + '%';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const safe = row => '#detail/' + encodeURIComponent(row.slug);
  const rankBand = r => r.rankBand.p10 + '–' + r.rankBand.p90;
  const span = r => r.rankBand.p90 - r.rankBand.p10;
  const fresh = () => ({ q: '', category: '', chain: '', decision: '', maxSpan: '', maxCost: '', below: false,
    watch: false, saved: false, sort: 'rank', direction: 1, page: 1 });
  let filters = fresh(), data, bySlug, selected = new Set(), scenarios = new Map(), saved = new Set();
  let auditQ = '', auditGroup = '';
  try { saved = new Set(JSON.parse(localStorage.getItem('token-radar-saved-v2') ?? '[]')); } catch { /* Storage may be disabled. */ }
  const sortFields = {
    rank: r => r.rank, name: r => r.name, tvl: r => r.tvl_usd, change: r => r.change_7d, age: r => r.tracking_days,
    value: r => r.implied_value_usd, span, decision: r => r.plan.decision,
    scenario: r => scenarioValue(r.value, scenarios.get(r.slug) ?? {}, r.plan.decision).net ?? null
  };
  const controls = [
    ['capital', 'Principal ($)'], ['entry', 'Entry fees ($)'], ['exit', 'Exit fees ($)'],
    ['minutes', 'Active time (min)'], ['wait', 'Capital tied up (days)'], ['apr', 'Capital opportunity cost (%/yr)'],
    ['hourly', 'Time value ($/hr)'], ['allocation', 'Hypothetical allocation (% of valued supply)'],
    ['share', 'Your hypothetical share of allocation (%)']
  ];
  const button = (action, text) => '<button type="button" data-action="' + action + '">' + text + '</button>';
  const checked = value => value ? ' checked' : '';
  const choices = (values, current, empty) => '<option value="">' + empty + '</option>' +
    values.map(v => '<option' + (v === current ? ' selected' : '') + '>' + esc(v) + '</option>').join('');
  const badge = label => '<span class="badge ' + label.toLowerCase().replaceAll(' ', '-') + '">' + esc(label) + '</span>';
  const small = (heading, value, note) => '<div class="stat"><small>' + heading + '</small><strong>' + value +
    '</strong><span>' + note + '</span></div>';
  function budget(r) { return scenarioValue(r.value, scenarioDefaults(r.plan.reviewMinutes), r.plan.decision).cost; }

  function matching() {
    const q = filters.q.trim().toLowerCase();
    const n = value => value === '' ? Infinity : Number(value);
    const get = sortFields[filters.sort];
    return data.rows.filter(r => (!q || (r.name + ' ' + r.slug).toLowerCase().includes(q)) &&
      (!filters.category || r.category === filters.category) && (!filters.chain || r.chains.includes(filters.chain)) &&
      (!filters.decision || r.plan.decision === filters.decision) && (!filters.below || r.tvl_usd < data.floor) &&
      (!filters.watch || r.watch) && (!filters.saved || saved.has(r.slug)) &&
      span(r) <= n(filters.maxSpan) && budget(r) <= n(filters.maxCost))
      .sort((a, b) => {
        const x = get(a), y = get(b);
        if (x == null || y == null) return Number(x == null) - Number(y == null) || a.rank - b.rank;
        return (x < y ? -1 : x > y ? 1 : 0) * filters.direction || a.rank - b.rank;
      });
  }
  const headers = [['rank', '#'], ['name', 'Protocol'], ['tvl', 'TVL'], ['change', '7d TVL'], ['age', 'Tracked'],
    ['value', 'Value if issued'], ['span', 'Rank P10–P90'], ['decision', 'Research status']];
  function toolbar() {
    const cats = [...new Set(data.rows.map(r => r.category).filter(Boolean))].sort();
    const chains = [...new Set(data.rows.flatMap(r => r.chains))].sort();
    const select = (key, label, values, any) => `<label>${label}<select data-filter="${key}">${choices(values, filters[key], any)}</select></label>`;
    const limit = (key, label) => `<label>${label}<input type="number" min="0" step="any" data-filter="${key}" value="${esc(filters[key])}"></label>`;
    return `<div class="filters">
      <label>Search<input id="q" data-filter="q" placeholder="Name or slug" value="${esc(filters.q)}"></label>
      ${select('category', 'Sector', cats, 'All sectors')}${select('chain', 'Network', chains, 'All networks')}
      ${select('decision', 'Read-only triage', ['Research next', 'Wait', 'Skip'], 'Any status')}
      ${limit('maxSpan', 'Max rank spread')}${limit('maxCost', 'Review budget ($)')}
    </div><div class="actions">
      ${[['Below ' + $(data.floor),'below'],['Watchlist only','watch'],['Saved only','saved']].map(([label,key]) =>
        `<label class="check"><input type="checkbox" data-filter="${key}"${checked(filters[key])}>${label}</label>`).join('')}
      <label class="check">Order <select id="board-order"><option value="rank">Official rank</option>
        <option value="scenario"${filters.sort === 'scenario' ? ' selected' : ''}>Scenario net</option></select></label>
      ${button('reset','Reset')}${button('csv','CSV')}</div>`;
  }
  function results() {
    const rows = matching(), size = 15;
    const pages = Math.max(1, Math.ceil(rows.length / size));
    filters.page = Math.min(filters.page, pages);
    const part = rows.slice((filters.page - 1) * size, filters.page * size);
    const relevant = (filters.below ? 'Below snapshot floor. ' : '') +
      (filters.maxSpan !== '' ? 'Rank band width ≤ ' + esc(filters.maxSpan) + '. ' : '') +
      (filters.maxCost !== '' ? 'Read-only time budget ≤ ' + money(Number(filters.maxCost)) + ' at $20/hr.' : '');
    document.querySelector('#results').innerHTML = '<div class="resulthead"><strong id="counts" role="status">' +
      rows.length + ' of ' + data.rows.length + ' protocols</strong><span>' + relevant + '</span></div>' +
      (!part.length ? '<p class="empty">No protocols match. Reset the filters to see the full board.</p>' :
        '<div class="table-scroll" tabindex="0" aria-label="Ranked protocols"><table><thead><tr>' +
        headers.map(([key, label]) => '<th scope="col"' + (filters.sort === key ? ' aria-sort="' +
          (filters.direction > 0 ? 'ascending' : 'descending') + '"' : '') + '><button data-sort="' + key + '">' + label +
          (filters.sort === key ? (filters.direction > 0 ? ' ↑' : ' ↓') : '') + '</button></th>').join('') +
        '<th scope="col">Tools</th></tr></thead><tbody>' + part.map(rowHtml).join('') + '</tbody></table></div>' +
        '<div class="pages">' + button('prev', 'Previous') + '<span>Page ' + filters.page + ' of ' + pages + '</span>' +
        button('next', 'Next') + '</div>');
    document.querySelector('[data-action=prev]')?.toggleAttribute('disabled', filters.page <= 1);
    document.querySelector('[data-action=next]')?.toggleAttribute('disabled', filters.page >= pages);
  }
  function rowHtml(r) {
    const net = filters.sort === 'scenario' ? sortFields.scenario(r) : undefined;
    const change = r.change_7d;
    const changeLabel = change == null ? '—' : (change > 0 ? '+' : '') + change.toFixed(2) + '%';
    return `<tr data-row="${esc(r.slug)}"><td class="rank">${r.rank}</td><td><a href="${safe(r)}"><b>${esc(r.name)}</b></a>
      <small>${esc(r.category ?? 'Unclassified')}${r.watch ? ' · Watchlist' : ''}${r.flags.includes('Watchlist conflict') ? ' · Conflict' : ''}</small></td>
      <td>${$(r.tvl_usd)}</td><td class="${change == null ? 'muted' : change >= 0 ? 'positive' : 'negative'}">${changeLabel}</td>
      <td>${r.tracking_days == null ? '—' : whole.format(r.tracking_days) + ' d'}</td>
      <td class="value">${$(r.value)}${net !== undefined ? `<small>Scenario ${money(net)}</small>` : ''}</td>
      <td>${rankBand(r)}<small>${r.confidence} peer support</small></td>
      <td>${badge(r.plan.decision)}<small>${r.plan.reviewMinutes} min · ${money(budget(r))} time</small></td>
      <td><div class="tools"><button data-save="${esc(r.slug)}" aria-label="Save ${esc(r.name)}" aria-pressed="${saved.has(r.slug)}">${saved.has(r.slug) ? '★' : '☆'}</button>
      <input type="checkbox" aria-label="Compare ${esc(r.name)}" data-compare="${esc(r.slug)}"${checked(selected.has(r.slug))}
      ${selected.size >= 2 && !selected.has(r.slug) ? 'disabled' : ''}></div></td></tr>`;
  }
  function board() {
    const v = data.validation.selected;
    main.innerHTML = '<section class="intro"><div><small class="eyebrow">DEFILLAMA SNAPSHOT · ' + data.date +
      '</small><h1>Token launch rankings</h1><p>Conditional market-cap proxy · Read-only research</p></div>' +
      '<a class="quiet" href="#method">Review the model →</a></section><div class="stats">' +
      small('Snapshot reconciled', data.total, data.rows.length + ' ranked · see ledger') +
      small('Watchlist coverage', data.rows.filter(r => r.watch).length + ' / ' + data.watchlist.length,
        data.rows.filter(r => r.flags.includes('Watchlist conflict')).length + ' flagged for scope review') +
      small('Nested held-out error', v.med.toFixed(2) + '× median', 'P80 ' + v.p80.toFixed(2) + '× · ' + v.n + ' priced tokens') +
      small('Later tracking cohort', data.validation.cohort.selected.med.toFixed(2) + '× median',
        data.validation.cohort.test + ' priced tokens · same snapshot') +
      '</div><section class="panel board" aria-label="Protocol filters and ranks">' + toolbar() + '<div id="results"></div></section>';
    results();
  }

  function detail(r) {
    const t = r.terms, source = r.plan.source;
    const terms = [t.alpha.toFixed(8), t.slope.toFixed(8) + ' × ln(TVL)', t.sector.toFixed(8), ...t.features.map(f => f.term.toFixed(8))];
    const tracked = (r.change_7d == null ? '7d unavailable' : r.change_7d.toFixed(2) + '% / 7d') +
      ' · ' + (r.tracking_days == null ? 'age unavailable' : r.tracking_days + ' days tracked');
    main.innerHTML = `<a class="quiet" href="#board">← Rankings</a>
      <section class="intro"><div><small class="eyebrow">RANK ${r.rank} · ${esc(r.category ?? 'Unclassified')}</small>
      <h1>${esc(r.name)}</h1><p>${esc(r.reason)} ${r.watch ? 'Official watchlist.' : ''}</p></div>${badge(r.plan.decision)}</section>
      <div class="stats">
        ${small('Sealed TVL', $(r.tvl_usd), tracked)}
        ${small('Value if issued', money(r.value), `80% band ${$(r.low)}–${$(r.high)}`)}
        ${small('Rank stability', rankBand(r), `${pct(r.rankBand.top10)} top-10 resamples · ${data.bootstrap.trials} trials`)}
        ${small('Read-only review', r.plan.reviewMinutes + ' min', `\$0 cash · ${money(budget(r))} time in zero-reward case`)}
      </div><div class="detail-grid"><section class="panel inset"><h2>From snapshot to valuation</h2>
      <p class="formula">USD = round(exp(${terms.join(' + ')}))</p>
      <p class="muted">Rounded coefficients · ${data.validation.model.name} · ${r.same} nearby sector peers / ${r.peerCount} usable records.</p>
      <table class="peers"><thead><tr><th>Nearest peers</th><th>TVL</th><th>Cap</th></tr></thead><tbody>
      ${r.peers.slice(0,4).map(p => `<tr><td>${esc(p.name)}${p.same ? ' · same sector' : ''}</td><td>${$(p.tvl)}</td><td>${$(p.cap)}</td></tr>`).join('')}
      </tbody></table><p class="muted">Without ${esc(r.omitted.slug)}’s family (largest cap among five nearest):
      ${$(r.omitted.value)} (${pct(r.omitted.value / r.value - 1)} vs. baseline). Rank band measures model stability.</p></section>
      <section class="panel inset"><h2>Protocol research plan</h2><p class="muted">${r.plan.evidence} ·
      ${esc(r.plan.network ?? 'Confirm deployment')} · Recheck in ${r.plan.cadence} days</p>
      <ol class="plan">${r.farm_steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
      ${source ? `<p class="source">${esc(source.url)}</p>` : ''}</section></div>
      <section class="panel inset scenario"><h2>Hypothetical reward and cost</h2>
      <p class="muted">Market cap × allocation × share = illustrative gross reward. Principal is assumed returned. Capital loss is outside this calculation.</p>
      <div class="scenario-inputs">${controls.map(([key, label]) => `<label>${label}
      <input min="0" step="any" type="number" data-input="${key}" ${['allocation','share'].includes(key) ? 'max="100"' : ''}></label>`).join('')}</div>
      <p>${button('scenario-reset','Reset scenario')}</p><div id="scenario-results" aria-live="polite"></div></section>`;
    scenarioPanel(r);
  }

  function scenarioPanel(r) {
    if (!scenarios.has(r.slug)) scenarios.set(r.slug, scenarioDefaults(r.plan.reviewMinutes));
    const values = scenarios.get(r.slug), s = scenarioValue(r.value, values, r.plan.decision);
    document.querySelectorAll('[data-input]').forEach(input => {
      if (document.activeElement !== input) input.value = values[input.dataset.input] ?? '';
    });
    const fields = [
      ['Fees', money(s.fees)], ['Cost of tied-up capital', money(s.capitalCost)], ['Total cost incl. time', money(s.cost)],
      ['No reward', money(s.zeroReward)], ['Break-even share × allocation', s.breakEven == null ? '—' : s.breakEven.toPrecision(3) + '%'],
      ['Gross reward', money(s.gross)], ['Net value', money(s.net)], ['Net / active hour', money(s.perHour)]
    ];
    document.querySelector('#scenario-results').innerHTML = `<p>${s.missing.length ? 'Insufficient assumptions. Check empty or invalid inputs.' : badge(s.decision)}</p>
      <dl class="calc">${fields.map(([k,v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
      <p class="muted">Negative net or blocked scope → Skip. Missing evidence or zero net → Wait. Positive net with evidence → Research next.</p>`;
  }

  function compare() {
    const [a,b] = [...selected].map(slug => bySlug.get(slug)).sort((x,y) => x.rank-y.rank);
    main.innerHTML = '<h1>Compare protocols</h1>';
    if (!a || !b) {
      main.innerHTML += '<p>Select two protocols on Rankings.</p>';
      return;
    }
    const result = globalThis.RadarValuation.compareRanks(a,b);
    const outcome = result.reversed ? `The order reverses near ${result.weight.toFixed(4)}×: ${result.values.map(money).join(' versus ')}.`
      : `No reversal in this range. At 0×: ${result.zero.map(money).join(' versus ')}. At 2×: ${result.twice.map(money).join(' versus ')}.`;
    main.innerHTML += `<div class="detail-grid">${[a,b].map(r => `<section class="panel inset"><h2><a href="${safe(r)}">${esc(r.name)}</a></h2>
      <p class="value">#${r.rank} · ${money(r.value)}</p><p>TVL ${$(r.tvl_usd)} · Bootstrap ranks ${rankBand(r)}</p>
      <p>TVL term ${r.terms.tvlTerm.toFixed(4)} log USD · Sector term ${r.terms.sector.toFixed(4)}</p>
      <p>Without largest peer family: ${money(r.omitted.value)}</p></section>`).join('')}</div>
      <section class="panel inset"><h2>Can the order reverse?</h2><p>${esc(a.name)} leads by ${money(a.value - b.value)}.
      Recomputed with sector weight from 0× to 2×. ${outcome}</p></section>`;
  }

  function ledger() {
    main.innerHTML = `<h1>Snapshot reconciliation</h1><p>${data.total} unique slugs · ${esc(data.source)}</p>
      <div class="group-cards">${Object.entries(data.counts).map(([k,v]) =>
        `<button data-state="${esc(k)}">${esc(k)} <b>${v}</b></button>`).join('')}</div>
      <div class="panel inset"><label>Search ledger <input id="audit-q" value="${esc(auditQ)}"></label>
      ${button('audit-reset','Clear')}<div id="audit-results"></div></div>`;
    ledgerResults();
  }

  function ledgerResults() {
    const rows = data.ledger.filter(l => (!auditGroup || l.state === auditGroup) &&
      (l.name + ' ' + l.slug).toLowerCase().includes(auditQ.toLowerCase()));
    document.querySelector('#audit-results').innerHTML = `<p role="status">${rows.length} matches ${esc(auditGroup)}</p>
      <div class="table-scroll" tabindex="0"><table><thead><tr><th>Slug</th><th>State</th><th>Reason and flags</th></tr></thead><tbody>
      ${rows.map(l => `<tr><td>${l.ranked ? `<a href="${safe(l)}">${esc(l.slug)}</a>` : esc(l.slug)}</td>
        <td>${esc(l.state)}</td><td>${esc(l.reason)}<small>${esc(l.flags.join(' · '))}</small></td></tr>`).join('')}
      </tbody></table></div>`;
  }

  function method() {
    const v = data.validation, later = v.cohort;
    const row = (name,r) => `<tr><th scope="row">${esc(name)}</th>${[r.n,r.med.toFixed(2),r.p80.toFixed(2),r.rmse.toFixed(2),
      r.rho?.toFixed(2) ?? '—',pct(r.cover50),pct(r.cover80)].map(x => `<td>${x}</td>`).join('')}</tr>`;
    main.innerHTML = `<h1>Valuation evidence</h1><section class="panel inset"><h2>Conditional market cap</h2>
      <p>Fit: ${v.model.name}. Growth, tracking age and network breadth were tested. Age starts when DefiLlama began tracking.</p>
      <p>${data.bootstrap.trials} family resamples (seed ${data.bootstrap.seed}). Value bands use cross-fitted log residuals.
      Outcomes, allocation and eligibility are unknown.</p>
      <p>Later tracking cohort ≥ ${later.cutoff} · earlier train ${later.train} · later test ${later.test} · missing ${later.missing}
      · shared-family purge ${later.purged}. Cross-sectional transfer inside one snapshot.</p></section>
      <section class="panel inset"><h2>Held-out comparison</h2><div class="table-scroll"><table><thead><tr>
      ${['Model / test','n','Median ×','P80 ×','Log RMSE','Spearman','50% cover','80% cover'].map(c => `<th>${c}</th>`).join('')}
      </tr></thead><tbody>${row('Nested selector · clean',v.selected)}${row('Later tracking cohort · ' + later.model,later.selected)}
      ${row('Nested selector · broader priced cohort',data.broaderValidation.selected)}${v.metrics.map(r => row(r.name,r)).join('')}</tbody></table></div></section>`;
  }
  function current() {
    const key = location.hash.slice(1);
    if (key.startsWith('detail/')) {
      try { return bySlug.get(decodeURIComponent(key.slice(7))); } catch { return undefined; }
    }
    return undefined;
  }
  function route() {
    const slug = location.hash.slice(1), row = current();
    if (row) detail(row);
    else if (slug === 'audit') ledger();
    else if (slug === 'method') method();
    else if (slug === 'compare') compare();
    else board();
    const active = row ? '#board' : '#' + (['audit', 'method', 'compare'].includes(slug) ? slug : 'board');
    document.querySelectorAll('nav a').forEach(a => a.getAttribute('href') === active ?
      a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  }
  const selectionCount = () => { document.querySelector('#compare-count').textContent = selected.size || ''; };
  function csv() {
    const cell = value => {
      const text = String(value ?? '');
      return '"' + (typeof value === 'string' && /^[=+\-@\t\r]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"';
    };
    const keys = ['rank', 'slug', 'name', 'tvl_usd', 'change_7d', 'tracking_days', 'implied_value_usd'];
    const lines = matching().map(r => [...keys.map(k => r[k]), r.rankBand.p10, r.rankBand.p90, r.plan.decision]);
    const blob = new Blob([[keys.concat('rank_p10', 'rank_p90', 'decision'), ...lines]
      .map(line => line.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url;
    link.download = 'token-launch-radar.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  main.addEventListener('input', event => {
    const el = event.target;
    if (el.dataset.filter) {
      filters[el.dataset.filter] = el.type === 'checkbox' ? el.checked : el.value;
      filters.page = 1;
      results();
    }
    if (el.id === 'audit-q') { auditQ = el.value; ledgerResults(); }
    if (el.dataset.input) {
      const row = current();
      scenarios.get(row.slug)[el.dataset.input] = el.value === '' ? null : el.valueAsNumber;
      scenarioPanel(row);
    }
  });
  main.addEventListener('change', event => {
    const el = event.target;
    if (el.dataset.compare) {
      if (el.checked && selected.size < 2) selected.add(el.dataset.compare);
      else selected.delete(el.dataset.compare);
      selectionCount();
      document.querySelectorAll('[data-compare]').forEach(box => { box.disabled = selected.size >= 2 && !box.checked; });
    }
    if (el.id === 'board-order') {
      filters.sort = el.value;
      filters.direction = el.value === 'scenario' ? -1 : 1;
      filters.page = 1;
      results();
    }
  });
  main.addEventListener('click', event => {
    const item = event.target.closest('button');
    if (!item) return;
    const { action, sort, save, state } = item.dataset;
    if (sort) {
      filters.direction = filters.sort === sort ? -filters.direction : ['tvl', 'value', 'change', 'age'].includes(sort) ? -1 : 1;
      filters.sort = sort;
      filters.page = 1;
      results();
      document.querySelector('[data-sort="' + sort + '"]').focus();
    }
    if (save) {
      if (saved.has(save)) saved.delete(save);
      else saved.add(save);
      try { localStorage.setItem('token-radar-saved-v2', JSON.stringify([...saved])); } catch { /* In-memory state still works. */ }
      if (filters.saved) results();
      else {
        item.setAttribute('aria-pressed', String(saved.has(save)));
        item.textContent = saved.has(save) ? '★' : '☆';
      }
    }
    if (state) { auditGroup = auditGroup === state ? '' : state; ledgerResults(); }
    if (action === 'reset') { filters = fresh(); board(); document.querySelector('#q').focus(); }
    if (action === 'csv') csv();
    if (action === 'next' || action === 'prev') {
      filters.page += action === 'next' ? 1 : -1;
      results();
      const replacement = document.querySelector('[data-action="' + action + '"]:not(:disabled)');
      (replacement ?? document.querySelector('.table-scroll')).focus();
    }
    if (action === 'audit-reset') { auditQ = ''; auditGroup = ''; ledger(); document.querySelector('#audit-q').focus(); }
    if (action === 'scenario-reset') {
      const row = current();
      scenarios.set(row.slug, scenarioDefaults(row.plan.reviewMinutes));
      scenarioPanel(row);
    }
  });
  window.addEventListener('hashchange', () => { if (data && location.hash !== '#main') { route(); main.focus({preventScroll: true}); window.scrollTo(0, 0); } });
  setTimeout(() => {
    try {
      const { raw, expected } = globalThis.RADAR_INPUT;
      const computed = globalThis.TokenRadar.runRadar(raw);
      const review = globalThis.TokenRadar.verifyProjection(computed, expected);
      if (!review.ok) throw new Error(review.differences.slice(0, 6).join(' · '));
      data = computed;
      bySlug = new Map(data.rows.map(r => [r.slug, r]));
      status.textContent = '✓ Recomputed · board matched';
      status.className = 'positive';
      route();
    } catch (error) {
      status.textContent = 'Verification failed';
      status.className = 'negative';
      main.innerHTML = '<h1>Snapshot mismatch</h1><p>' + esc(error.message) + '</p>';
    }
  }, 0);
})();
