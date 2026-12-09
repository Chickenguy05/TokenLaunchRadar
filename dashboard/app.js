(() => {
  'use strict';
  const d = globalThis.RADAR;
  const main = document.getElementById('main');
  if (!d) {
    main.textContent = 'Generated data.js is missing. Open the dashboard in the generated output directory.';
    return;
  }
  const $ = (q) => document.querySelector(q);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, ch =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const moneyNF = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
  const intNF = new Intl.NumberFormat('en-US');
  const money = (v) => Number.isFinite(v) ? '$' + moneyNF.format(v) : 'Not recorded';
  const finite = (v, decimals = 1) => Number.isFinite(v) ? v.toFixed(decimals) : 'Not recorded';
  const count = (v) => intNF.format(v);
  const rowIdx = new Map(d.rows.map(r => [r.slug, r]));
  const ordered = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  const uniq = (xs) => [...new Set(xs)].sort(ordered);
  const defaults = { q: '', cat: '', chain: '', conf: '', risk: '', scope: '', minTvl: '', maxTvl: '', minValue: '', maxValue: '' };
  const f = { ...defaults };
  let key = 'rank';
  let down = false;
  let page = 0;
  let view = '';
  let auditLimit = 60;
  const perPage = 18;
  let saved = new Set();
  try { saved = new Set(JSON.parse(localStorage.getItem('radar.saved.v1') ?? '[]').filter(x => rowIdx.has(x))); } catch {}
  const compared = new Set();
  const metric = (v, label) => '<div class="metric"><b>' + esc(v) + '</b><span>' + esc(label) + '</span></div>';
  const pill = (v, kind = String(v).toLowerCase()) => '<span class="pill ' + esc(kind) + '">' + esc(v) + '</span>';
  const btn = (label, action, extra = '') => '<button type="button" class="button ' + esc(extra) + '" data-action="' + esc(action) + '">' + esc(label) + '</button>';
  const options = (xs, first) => '<option value="">' + esc(first) + '</option>' + xs.map(x => '<option value="' + esc(x) + '">' + esc(x) + '</option>').join('');
  const controls = [
    ['cat', 'Category', uniq(d.rows.map(r => r.category).filter(Boolean)), 'All categories'],
    ['chain', 'Chain', uniq(d.rows.flatMap(r => r.chains)), 'All chains'],
    ['conf', 'Evidence', ['High', 'Medium', 'Low'], 'Any evidence'],
    ['risk', 'Risk', ['Elevated', 'Structural'], 'Any risk']
  ];
  const ranges = [['minTvl','Min TVL ($M)'],['maxTvl','Max TVL ($M)'],['minValue','Min value ($M)'],['maxValue','Max value ($M)']];
  const currentMethod = d.validation.metrics[d.validation.winner];
  const cLink = (slug) => '#detail/' + encodeURIComponent(slug);
  $('#snapshot').textContent = 'SNAPSHOT · ' + d.date;

  function filtered() {
    const q = f.q.trim().toLowerCase();
    return d.rows.filter(r => {
      const term = !q || [r.name, r.slug, r.category, ...r.chains].join(' ').toLowerCase().includes(q);
      return term && (!f.cat || r.category === f.cat) && (!f.chain || r.chains.includes(f.chain)) &&
        (!f.conf || r.confidence === f.conf) && (!f.risk || r.risk === f.risk) &&
        (!f.scope || (f.scope === 'watch' ? r.watch : saved.has(r.slug))) &&
        (!f.minTvl || r.tvl_usd >= Number(f.minTvl) * 1e6) && (!f.maxTvl || r.tvl_usd <= Number(f.maxTvl) * 1e6) &&
        (!f.minValue || r.implied_value_usd >= Number(f.minValue) * 1e6) &&
        (!f.maxValue || r.implied_value_usd <= Number(f.maxValue) * 1e6);
    }).sort((a, b) => {
      const diff = typeof a[key] === 'number' ? a[key] - b[key] : ordered(String(a[key]), String(b[key]));
      return (down ? -diff : diff) || a.rank - b.rank;
    });
  }

  function chart(rows) {
    if (!rows.length) return '<p class="empty">The plot follows your filters. Clear them to restore the data.</p>';
    const width = 600, height = 148;
    const lowX = Math.floor(Math.log10(Math.min(...d.rows.map(r => Math.max(1, r.tvl_usd)))));
    const highX = Math.ceil(Math.log10(Math.max(...d.rows.map(r => r.tvl_usd))));
    const lowY = Math.floor(Math.log10(Math.min(...d.rows.map(r => r.implied_value_usd))));
    const highY = Math.ceil(Math.log10(Math.max(...d.rows.map(r => r.implied_value_usd))));
    const left = 58, top = 8, right = width - 18, bottom = 114;
    const project = (v, lo, hi, a, b) => a + (Math.log10(Math.max(1, v)) - lo) / Math.max(1, hi - lo) * (b - a);
    const x = v => project(v, lowX, highX, left, right);
    const y = v => project(v, lowY, highY, bottom, top);
    let grid = '<line x1="' + left + '" x2="' + left + '" y1="' + top + '" y2="' + bottom + '" stroke="#385461"/>';
    for (let i = lowY; i <= highY; i++) {
      const at = y(10 ** i);
      grid += '<line x1="' + left + '" x2="' + right + '" y1="' + at + '" y2="' + at + '" stroke="#385461" opacity=".5"/>' +
        '<text x="' + (left - 7) + '" y="' + (at + 3) + '" text-anchor="end">' + money(10 ** i) + '</text>';
    }
    for (let i = lowX; i <= highX; i++) grid += '<text x="' + x(10 ** i) + '" y="130" text-anchor="middle">' + money(10 ** i) + '</text>';
    grid += '<text x="9" y="142">Value ↑</text><text x="' + right + '" y="145" text-anchor="end">TVL →</text>';
    const dots = rows.map(r => '<circle cx="' + x(r.tvl_usd).toFixed(2) + '" cy="' + y(r.implied_value_usd).toFixed(2) +
      '" r="' + (r.watch ? 4.6 : 3.6) + '" fill="' + (r.watch ? '#f5c276' : '#8ce0c1') + '" opacity=".85"><title>' +
      esc(r.name) + ' · TVL ' + money(r.tvl_usd) + ' · estimated ' + money(r.implied_value_usd) + '</title></circle>').join('');
    return '<svg class="plot" role="img" aria-label="Log scale scatter plot of TVL versus implied conditional value" viewBox="0 0 ' +
      width + ' ' + height + '" preserveAspectRatio="none">' + grid + dots + '</svg>';
  }

  function bars(rows) {
    if (!rows.length) return '<p class="empty">No categories in this view.</p>';
    const dict = new Map();
    for (const r of rows) dict.set(r.category ?? 'Unclassified', (dict.get(r.category ?? 'Unclassified') ?? 0) + 1);
    const top = [...dict].sort((a,b) => b[1] - a[1] || ordered(a[0], b[0])).slice(0, 6);
    return '<div class="bars">' + top.map(([k,n]) => '<div class="barrow"><strong>' + esc(k) +
      '</strong><div class="track"><div class="fill" style="width:' + (100*n/top[0][1]).toFixed(1) +
      '%"></div></div><span class="number">' + n + '</span></div>').join('') + '</div>';
  }

  function board() {
    main.innerHTML = '<section class="hero"><div><div class="eyebrow">Pre-token protocol research</div><h1>Token Launch Radar</h1>' +
      '<p class="subtitle">Ranked by estimated token value <strong>if launched</strong>. Explore the peers, uncertainty and the next research step.</p></div>' +
      '<div class="metrics">' + metric(d.total, 'Snapshot protocols') + metric(d.rows.length, 'Ranked candidates') +
      metric(d.watchCount + '/' + d.watchCount, 'Watchlist covered') + '</div></section>' +
      '<div class="stats"><section class="panel tile"><div class="section-head"><h3>TVL vs. implied value</h3><small>USD · log scales</small></div>' +
      '<div id="chart"></div><div class="flag">● Mint: candidate &nbsp; <span style="color:var(--gold)">● Gold: official watchlist</span></div></section>' +
      '<section class="panel tile"><div class="section-head"><h3>Category concentration</h3><small>Protocols in view</small></div>' +
      '<div id="bars"></div></section></div>' +
      '<aside class="panel-note"><b>MODEL</b><span>' + esc(currentMethod.name) + ' · ' + d.validation.n +
      ' validation records · ' + finite(d.validation.outer.med,2) + '× nested median error · ' +
      finite(d.validation.outer.coverage * 100,0) + '% empirical band coverage</span></aside>' +
      '<section class="panel board"><div class="board-head"><div><h2>Ranked protocols</h2><p id="counts" class="counts" aria-live="polite"></p></div>' +
      '<div class="actions">' + btn('Official watchlist','watch','quiet') + btn('Saved','saved','quiet') + btn('Export CSV','csv','quiet') + '</div></div>' +
      '<div class="filters"><div class="field search"><label for="q">Search protocols</label><input id="q" data-f="q" type="search" placeholder="Name, ticker slug or chain"></div>' +
      controls.map(([id,label,xs,empty]) => '<div class="field"><label for="' + id + '">' + label + '</label><select id="' + id + '" data-f="' +
        id + '">' + options(xs, empty) + '</select></div>').join('') + btn('Reset','reset','quiet') + '</div><div id="chips" class="chips"></div>' +
      '<details class="advanced"><summary>TVL and value ranges</summary><div class="advanced-fields">' + ranges.map(([id,label]) => '<div class="field"><label for="' +
      id + '">' + label + '</label><input id="' + id + '" data-f="' + id + '" type="number" min="0" step="any"></div>').join('') +
      '</div></details><div id="results"></div></section>';
    for (const input of main.querySelectorAll('[data-f]')) input.value = f[input.dataset.f];
    draw();
  }

  const heads = [['rank','Rank'],['name','Protocol'],['category','Category'],['tvl_usd','TVL'],['implied_value_usd','Implied value'],
    ['low','Range, low–high'],['confidence','Evidence'],['risk','Risk']];
  function draw() {
    const rows = filtered();
    const maxPage = Math.max(0, Math.ceil(rows.length / perPage) - 1);
    page = Math.min(maxPage, Math.max(0, page));
    $('#chart').innerHTML = chart(rows);
    $('#bars').innerHTML = bars(rows);
    $('#counts').textContent = count(rows.length) + ' of ' + count(d.rows.length) + ' candidates · select a protocol for its research plan';
    for (const button of main.querySelectorAll('[data-action="watch"], [data-action="saved"]')) {
      const active = f.scope === button.dataset.action;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', active);
    }
    const filterLabels = Object.fromEntries([...controls.map(x => x.slice(0, 2)), ...ranges, ['q','Search'],['scope','List']]);
    $('#chips').innerHTML = Object.entries(f).filter(([,v]) => v).map(([k,v]) => '<button type="button" data-clear="' +
      esc(k) + '" class="chip" aria-label="Remove ' + esc(filterLabels[k]) + ' filter">' + esc(filterLabels[k]) + ': ' + esc(v) + ' ×</button>').join('');
    if (!rows.length) {
      $('#results').innerHTML = '<div class="empty">No protocols match the current filters. ' + btn('Clear all filters','reset') + '</div>';
      return;
    }
    $('#results').innerHTML = '<div class="table-scroll"><table><thead><tr>' + heads.map(([k,label]) => '<th aria-sort="' +
      (key === k ? (down ? 'descending' : 'ascending') : 'none') + '"><button type="button" class="sort" aria-pressed="' +
      (key === k) + '" data-sort="' + k + '">' + label + (key === k ? (down ? ' ↓' : ' ↑') : '') + '</button></th>').join('') +
      '<th>Save / Compare</th></tr></thead><tbody>' + rows.slice(page*perPage, (page+1)*perPage).map(r => '<tr><td class="num">' +
      String(r.rank).padStart(2,'0') + '</td><td><a class="protocol" href="' + esc(cLink(r.slug)) + '">' + esc(r.name) + '</a>' +
      '<span class="cell-sub">' + esc(r.chains.slice(0,2).join(' · ') || 'Chain not recorded') + (r.chains.length > 2 ? ' +' + (r.chains.length-2) : '') +
      (r.watch ? ' · Watchlist' : '') + '</span></td><td>' + esc(r.category ?? 'Unclassified') + '</td><td class="num">' +
      money(r.tvl_usd) + '</td><td class="num value">' + money(r.implied_value_usd) + '</td><td class="num">' + money(r.low) + ' – ' +
      money(r.high) + '</td><td>' + pill(r.confidence) + '</td><td>' + pill(r.risk) + '</td><td><div class="icons">' +
      '<button class="icon" type="button" data-save="' + esc(r.slug) + '" aria-pressed="' + saved.has(r.slug) +
      '" aria-label="Save ' + esc(r.name) + '">' + (saved.has(r.slug) ? '★' : '☆') + '</button>' +
      '<input class="check" type="checkbox" data-compare="' + esc(r.slug) + '" aria-label="Compare ' + esc(r.name) + '"' +
      (compared.has(r.slug) ? ' checked' : (compared.size >= 4 ? ' disabled' : '')) + '></div></td></tr>').join('') +
      '</tbody></table></div><div class="paging"><span>Showing ' + (page*perPage+1) + '–' + Math.min(rows.length,(page+1)*perPage) +
      ' of ' + count(rows.length) + '</span><div><button type="button" class="button quiet" data-action="prev"' +
      (page===0?' disabled':'') + '>Previous</button><button type="button" class="button quiet" data-action="next"' +
      (page===maxPage?' disabled':'') + '>Next</button></div></div>';
  }

  function detail(r) {
    const log = v => Math.log(Math.max(1,v));
    const spot = Math.max(0,Math.min(100,100*(log(r.implied_value_usd)-log(r.low)) / (log(r.high)-log(r.low) || 1)));
    const facts = (items) => '<div class="facts">' + items.map(([a,b]) => '<div class="fact"><span>' + esc(a) + '</span><b>' + esc(b) + '</b></div>').join('') + '</div>';
    const peerRows = r.peers.map(p => '<div class="peer-row"><div><strong>' + esc(p.name) + '</strong><span class="cell-sub">' +
      esc(p.category ?? 'Unclassified') + (p.same ? ' · same category' : '') + '</span></div><div class="track"><div class="fill" style="width:' +
      (100 * p.cap / Math.max(...r.peers.map(x => x.cap))).toFixed(1) + '%"></div></div><div class="num">' + money(p.cap) +
      '<span class="cell-sub">' + finite(p.multiple,2) + '× TVL</span></div></div>').join('');
    main.innerHTML = '<a href="#board" class="back">← Back to rankings</a><div class="detail-head"><div><div class="eyebrow">Rank ' +
      r.rank + ' · Protocol detail</div><h1>' + esc(r.name) + '</h1><div class="tags">' + pill(r.category ?? 'Unclassified','category') +
      pill(r.chains.join(' · ') || 'Unknown chain','chain') + (r.watch ? pill('Official watchlist','watch') : '') + '</div></div>' +
      '<div class="actions"><button type="button" class="button quiet" data-save="' + esc(r.slug) + '" aria-pressed="' + saved.has(r.slug) +
      '">' + (saved.has(r.slug) ? '★ Saved' : '☆ Save for research') + '</button><button type="button" class="button quiet" data-dcompare="' +
      esc(r.slug) + '">' + (compared.has(r.slug)?'Remove comparison':'Add to comparison') + '</button></div></div>' +
      '<div class="detail-grid"><div class="stack"><section class="panel detail-tile"><div class="section-head"><h2>Conditional value</h2>' +
      pill(r.confidence + ' evidence',r.confidence.toLowerCase()) + '</div><div class="estimate-line"><div><span>Market-cap proxy · if launched</span><strong>' +
      money(r.implied_value_usd) + '</strong></div><div><span>Observed TVL</span><b class="num">' + money(r.tvl_usd) +
      '</b></div></div><div class="interval" aria-label="Model estimate lies between the low and high scenarios"><i style="left:' + spot +
      '%"></i></div><div class="range-label"><span>Low ' + money(r.low) + '</span><span>High ' + money(r.high) +
      '</span></div><p>Empirical error band from held-out token records, widened for weak peers or model disagreement.</p>' +
      facts([['Selected model',currentMethod.name],['Nearest comparable category match',r.same_category_peers+' / 10'],
        ['Peer-only estimate',money(r.peer_value)],['TVL change, 7 days',r.change_7d === null ? 'Not recorded' : finite(r.change_7d,2)+'%']]) + '</section>' +
      '<section class="panel detail-tile"><div class="section-head"><h2>Comparable token records</h2><small>Market cap · USD</small></div>' +
      '<div class="peer-list"><div class="peer-row peer-head"><span>Protocol</span><span>Relative market cap</span><span>Cap / TVL</span></div>' +
      peerRows + '</div><p>Nearby peers cross-check the selected estimate. They are ranked by TVL, category and chain similarity.</p></section>' +
      '<section class="panel detail-tile"><h2>What can change the result</h2><p><b>Upside.</b> ' + esc(r.upside) +
      '</p><p><b>Downside.</b> ' + esc(r.downside) + '</p></section></div>' +
      '<div class="stack"><section class="panel detail-tile"><div class="section-head"><h2>Research plan</h2>' + pill(r.risk + ' risk',r.risk.toLowerCase()) +
      '</div><p>Read-only verification, cost checks and a stop rule before committing funds.</p><ol class="plan">' +
      r.farm_steps.map(s => '<li>' + esc(s) + '</li>').join('') + '</ol></section>' +
      '<section class="panel detail-tile"><h2>Evidence and gaps</h2><p>' + esc(r.eligibility) + '</p><p><b>Verify.</b> ' + esc(r.evidence) +
      '</p>' + (r.reference ? '<p><b>Primary documentation · for diligence only.</b> <span class="source-text">' +
      esc(r.reference.url) + '</span></p>' : '') +
      '<p><b>Missing from snapshot.</b> Contract, token ownership and rights, fees, revenue, FDV, campaign terms and launch history.</p></section></div></div>';
  }

  function methodology() {
    const models = d.validation.metrics.map((m,i) => '<tr><td>' + esc(m.name) + (i===d.validation.winner?' · selected':'') +
      '</td><td class="num">' + finite(m.med,2) + '×</td><td class="num">' + finite(m.p80,2) + '×</td><td class="num">' +
      finite(m.signed,2) + '×</td></tr>').join('');
    main.innerHTML = '<section class="body-page"><div class="eyebrow">Model notes</div><h1>Methodology</h1>' +
      '<p class="subtitle">The displayed value is a conditional market-cap proxy. The ranking does not estimate launch timing or reward size.</p>' +
      '<section class="panel tile"><h2>Held-out comparison</h2><p class="metric-note">' + d.validation.n +
      ' independently identified token records · five grouped folds (' + d.validation.folds.join(', ') +
      ') · market cap hidden at prediction time. Values are multiplicative errors, lower is better except median bias where 1× is centered.</p>' +
      '<div class="table-scroll"><table><thead><tr><th>Candidate model</th><th>Median error</th><th>P80 error</th><th>Median actual / estimated</th></tr></thead><tbody>' +
      models + '</tbody></table></div><p class="metric-note"><strong>Independent model-selection check.</strong> An outer fold is held out while inner folds choose the model and calibrate its interval. Across outer folds, median error ' +
      finite(d.validation.outer.med,2) + '×, P80 error ' + finite(d.validation.outer.p80,2) + '× and empirical interval coverage ' +
      finite(100*d.validation.outer.coverage,1) + '%. Spearman ' + finite(d.validation.outer.spearman,2) + ', within 2× ' +
      finite(100*d.validation.outer.within2,1) + '% and within 3× ' + finite(100*d.validation.outer.within3,1) +
      '%.</p></section><div class="method-grid"><section class="panel tile"><h2>Eligibility</h2>' +
      '<ul class="notes"><li>Official watchlist is preserved and conflicting signals are labeled.</li><li>CoinGecko ID or a market cap is evidence of a token record. Ticker-only records need review.</li>' +
      '<li>Clear bridge/exchange records are out of scope. Derivative markers are reviewed rather than assumed to prove an existing governance token.</li>' +
      '<li>Only exact slugs are ranked. Versioned products or a known token-bearing family member are set aside outside the required watchlist.</li></ul></section>' +
      '<section class="panel tile"><h2>Model and limitations</h2><ul class="notes"><li>Use the frozen fields TVL, category and chain context. Market cap is the comparison target rather than FDV.</li>' +
      '<li>Peer matching uses log-TVL distance, category penalty and chain overlap. The robust curve fits median pair slopes with category residual shrinkage.</li>' +
      '<li>Model selection uses median log error plus a tail penalty. Scenario bands use the observed residual spread and local peer gaps. Evidence labels are heuristic.</li>' +
      '<li>Validation holds out current listed tokens within one cross-section. It cannot verify real future launches or campaign economics.</li></ul></section></div>' +
      '<section class="panel tile"><h2>Frozen data</h2><p class="metric-note">' + esc(d.source) + '</p><p class="metric-note">Missing market cap ' +
      d.missing.cap + ' · ticker ' + d.missing.symbol + ' · CoinGecko ID ' + d.missing.gecko + ' · listing date ' + d.missing.listed +
      ' · seven-day TVL change ' + d.missing.change + '. Fees and revenue are absent from the schema.</p></section></section>';
  }

  function audit() {
    main.innerHTML = '<section class="body-page"><div class="eyebrow">Snapshot reconciliation</div><h1>Data audit</h1>' +
      '<p class="subtitle">Review the evidence and inclusion decision for all ' + count(d.total) + ' records.</p><div class="audit-counts">' +
      Object.entries(d.counts).map(([k,v]) => metric(v,k)).join('') + '</div><section class="panel tile"><div class="audit-search">' +
      '<input type="search" id="audit-q" aria-label="Find a snapshot protocol" placeholder="Search a name or slug">' +
      '<select id="audit-state" aria-label="Eligibility status">' + options(Object.keys(d.counts).sort(ordered),'All statuses') +
      '</select></div><div id="audit-results"></div></section></section>';
    drawAudit();
  }
  function drawAudit() {
    const q = $('#audit-q').value.trim().toLowerCase(), state = $('#audit-state').value;
    const list = d.ledger.filter(r => (!state || state===r.state) && (!q || (r.slug + ' ' + r.name).toLowerCase().includes(q)));
    $('#audit-results').innerHTML = list.length ? '<div class="table-scroll"><table class="audit-table"><thead><tr><th>Protocol</th><th>Category</th><th>Status</th><th>Evidence</th></tr></thead><tbody>' +
      list.slice(0,auditLimit).map(r => '<tr><td>' + (rowIdx.has(r.slug) ? '<a href="' + esc(cLink(r.slug)) + '">' + esc(r.name) + '</a>' : esc(r.name)) +
      '</td><td>' + esc(r.category ?? 'Unclassified') + '</td><td>' + pill(r.state) + '</td><td>' + esc(r.note) + '</td></tr>').join('') +
      '</tbody></table></div><div class="paging"><span>Showing ' + Math.min(auditLimit,list.length) + ' of ' + list.length + '</span>' +
      (list.length > auditLimit ? btn('Show more','audit-more') : '') + '</div>' : '<p class="empty">No matching snapshot records.</p>';
  }

  function compare() {
    const rows = [...compared].map(s => rowIdx.get(s)).filter(Boolean);
    main.innerHTML = '<section class="body-page"><div class="eyebrow">Side by side</div><h1>Compare protocols</h1>' +
      '<p class="subtitle">Select up to four candidates on the rankings table to compare their assumptions.</p>' +
      (rows.length ? '<div class="compare-grid">' + rows.map(r => '<section class="panel detail-tile"><div class="section-head"><h2><a href="' +
        esc(cLink(r.slug)) + '">' + esc(r.name) + '</a></h2><button type="button" class="button quiet" data-dcompare="' + esc(r.slug) +
        '">Remove</button></div><div class="tags">' + pill(r.confidence) + pill(r.risk) + pill(r.category ?? 'Unclassified','category') +
        '</div><p>Conditional value <strong class="value mono">' + money(r.implied_value_usd) + '</strong> · ' + money(r.low) + ' to ' +
        money(r.high) + '</p><p>TVL ' + money(r.tvl_usd) + ' · matching category peers ' + r.same_category_peers + '/10</p><p>' +
        esc(r.eligibility) + '</p><p><b>Verify.</b> ' + esc(r.evidence) + '</p><p><b>First step.</b> ' + esc(r.farm_steps[0]) +
        '</p></section>').join('') + '</div>' : '<div class="panel tile empty"><a href="#board">Choose candidates from the rankings.</a></div>') + '</section>';
  }

  function route(scroll = true) {
    const hash = location.hash.slice(1) || 'board';
    const [part, parameter] = hash.split('/');
    const requested = new URLSearchParams(part.split('?')[1] ?? '');
    view = part.split('?')[0];
    const contexts = ['board','method','audit','compare','detail'];
    if (!contexts.includes(view)) view='board';
    for (const l of document.querySelectorAll('[data-nav]')) {
      if (l.dataset.nav === (view==='detail' ? 'board' : view)) l.setAttribute('aria-current','page');
      else l.removeAttribute('aria-current');
    }
    $('#compare-count').textContent = compared.size ? ' (' + compared.size + ')' : '';
    if (view==='detail') {
      let slug = '';
      try { slug=decodeURIComponent(parameter ?? ''); } catch {}
      const row = rowIdx.get(slug);
      if (row) detail(row);
      else main.innerHTML='<section class="body-page"><h1>Protocol unavailable</h1><a href="#board">Back to rankings</a></section>';
    } else if (view==='method') methodology();
    else if (view==='audit') audit();
    else if (view==='compare') compare();
    else {
      if (requested.has('category') && controls[0][2].includes(requested.get('category'))) f.cat = requested.get('category');
      board();
    }
    if (scroll) window.scrollTo(0,0);
  }

  function toggleCompare(slug) {
    if (!rowIdx.has(slug)) return;
    if (compared.has(slug)) compared.delete(slug);
    else if (compared.size < 4) compared.add(slug);
    $('#compare-count').textContent=compared.size?' (' + compared.size + ')':'';
  }
  function exportCsv() {
    const cols = ['rank','slug','name','category','tvl_usd','implied_value_usd','low','high','confidence','risk','watch'];
    const field = v => '"' + String(v ?? '').replace(/^[=+@\t\r-]/, x => "'" + x).replaceAll('"','""') + '"';
    const csv = [cols.join(','), ...filtered().map(r => cols.map(k => field(r[k])).join(','))].join('\r\n');
    const url=URL.createObjectURL(new Blob([csv], { type:'text/csv;charset=utf-8' }));
    const link=document.createElement('a');
    link.href=url; link.download='token-launch-radar.csv'; link.click();
    setTimeout(() => URL.revokeObjectURL(url),500);
  }

  main.addEventListener('input', e => {
    const input=e.target;
    if (input.dataset.f && input.tagName !== 'SELECT') {
      f[input.dataset.f]=input.value; page=0; draw();
    } else if (input.id==='audit-q') { auditLimit=60; drawAudit(); }
  });
  main.addEventListener('change', e => {
    const input=e.target;
    if (input.dataset.f && input.tagName==='SELECT') { f[input.dataset.f]=input.value; page=0; draw(); }
    if (input.dataset.compare) { toggleCompare(input.dataset.compare); draw(); }
    if (input.id==='audit-state') { auditLimit=60; drawAudit(); }
  });
  main.addEventListener('click', e => {
    const b=e.target.closest('button');
    if (!b || b.disabled) return;
    const { action, sort, save, clear, dcompare }=b.dataset;
    if (sort) {
      down=key===sort?!down:['tvl_usd','implied_value_usd','low'].includes(sort);
      key=sort; page=0; draw();
      main.querySelector('[data-sort="'+sort+'"]')?.focus();
    } else if (save && rowIdx.has(save)) {
      if (saved.has(save)) saved.delete(save); else saved.add(save);
      try { localStorage.setItem('radar.saved.v1',JSON.stringify([...saved])); } catch {}
      if (view==='board') draw(); else route(false);
    } else if (clear) {
      f[clear]=''; page=0;
      const control=main.querySelector('[data-f="'+clear+'"]');
      if (control) control.value='';
      draw();
    } else if (dcompare) { toggleCompare(dcompare); route(false); }
    else if (action==='reset') { Object.assign(f,defaults); key='rank'; down=false; page=0; board(); }
    else if (action==='watch' || action==='saved') { f.scope=f.scope===action?'':action; page=0; draw(); }
    else if (action==='csv') exportCsv();
    else if (action==='prev' || action==='next') { page += action==='next'?1:-1; draw(); $('.board').scrollIntoView(); }
    else if (action==='audit-more') { auditLimit+=60; drawAudit(); }
  });
  addEventListener('hashchange', () => route());
  route();
})();
