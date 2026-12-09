(() => {
  const main = document.querySelector('#main');
  const status = document.querySelector('#verification');
  const P = globalThis.RadarPlanning;
  const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
  const short = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 2 });
  const money = n => n == null ? '—' : usd.format(n);
  const compact = n => n == null ? '—' : short.format(n);
  const pct = n => n == null ? '—' : (n * 100).toFixed(1) + '%';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const link = r => '#detail/' + encodeURIComponent(r.slug);
  const band = r => r.rankBand.p10 + '–' + r.rankBand.p90;
  const spread = r => r.rankBand.p90 - r.rankBand.p10;
  const fresh = () => ({ q:'', category:'', chain:'', decision:'', maxSpan:'', maxCost:'', below:false,
    watch:false, saved:false, sort:'rank', direction:1, page:1 });
  let filters = fresh(), data, bySlug, evidence, auditQ = '', auditGroup = '';
  let selected = new Set(), saved = new Set();
  const scenarios = new Map();
  const pair = { allocation:null, share:null, hourly:20, entry:0, exit:0 };
  try {
    const stored = JSON.parse(localStorage.getItem('token-radar-saved-v2') ?? '[]');
    if (Array.isArray(stored)) saved = new Set(stored.filter(s => typeof s === 'string'));
  } catch { /* Read-only storage keeps the in-memory session usable. */ }
  const button = (action, text) => `<button type="button" data-action="${action}">${text}</button>`;
  const badge = s => `<span class="badge ${s.toLowerCase().replaceAll(' ','-')}">${esc(s)}</span>`;
  const stat = (label, value, note) => `<div class="stat"><small>${label}</small><strong>${value}</strong><span>${note}</span></div>`;
  const check = n => n ? ' checked' : '';
  const fields = [['capital','Principal ($)'],['entry','Entry fees ($)'],['exit','Exit fees ($)'],
    ['minutes','Active time (min)'],['wait','Capital tied up (days)'],['apr','Capital cost (%/yr)'],
    ['hourly','Time value ($/hr)'],['allocation','Allocation (%)'],['share','Your share (%)']];
  const budget = r => P.scenarioValue(r.value, P.scenarioDefaults(r.plan.reviewMinutes), r.plan.decision).cost;
  const sorters = { rank:r=>r.rank, name:r=>r.name, tvl:r=>r.tvl_usd, change:r=>r.change_7d,
    age:r=>r.tracking_days, value:r=>r.value, span:spread, decision:r=>r.plan.decision,
    scenario:r=>P.scenarioValue(r.value, scenarios.get(r.slug) ?? {}, r.plan.decision).net ?? null };
  function matching() {
    const q = filters.q.trim().toLowerCase();
    return data.rows.filter(r => (!q || (r.name+' '+r.slug).toLowerCase().includes(q)) &&
      (!filters.category || r.category === filters.category) && (!filters.chain || r.chains.includes(filters.chain)) &&
      (!filters.decision || r.plan.decision === filters.decision) && (!filters.below || r.tvl_usd < data.floor) &&
      (!filters.watch || r.watch) && (!filters.saved || saved.has(r.slug)) &&
      (filters.maxSpan === '' || spread(r) <= Number(filters.maxSpan)) &&
      (filters.maxCost === '' || budget(r) <= Number(filters.maxCost)))
      .sort((a,b) => {
        const x = sorters[filters.sort](a), y = sorters[filters.sort](b);
        if (x == null || y == null) return Number(x == null)-Number(y == null) || a.rank-b.rank;
        return (x < y ? -1 : x > y ? 1 : 0)*filters.direction || a.rank-b.rank;
      });
  }
  const panel = (title,body) => `<section class="panel inset"><h2>${title}</h2>${body}</section>`;
  const table = (heads,rows) => `<div class="table-scroll"><table><thead><tr>${heads.map(h=>'<th>'+h+'</th>').join('')}</tr></thead>
    <tbody>${rows.map(cells=>'<tr>'+cells.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`;
  const inputs = (items,attr,values) => `<div class="scenario-inputs">${items.map(([key,label])=>
    `<label>${label}<input type="number" min="0" step="any" data-${attr}="${key}" value="${values[key] ?? ''}"></label>`).join('')}</div>`;
  function toolbar() {
    const choose = (key,label,values) => `<label>${label}<select data-filter="${key}"><option value="">All</option>${values.map(v =>
      `<option${v === filters[key] ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`;
    const limit = (key,label) => `<label>${label}<input type="number" min="0" data-filter="${key}" value="${esc(filters[key])}"></label>`;
    return `<div class="filters"><label>Search<input id="q" data-filter="q" value="${esc(filters.q)}" placeholder="Name or slug"></label>
      ${choose('category','Sector',[...new Set(data.rows.map(r=>r.category).filter(Boolean))].sort())}
      ${choose('chain','Network',[...new Set(data.rows.flatMap(r=>r.chains))].sort())}
      ${choose('decision','Read-only triage',['Research next','Wait','Skip'])}
      ${limit('maxSpan','Max rank spread')}${limit('maxCost','Review budget ($)')}</div>
      <div class="actions">${[['below','Below '+compact(data.floor)],['watch','Watchlist only'],['saved','Saved only']].map(([key,label])=>
      `<label class="check"><input type="checkbox" data-filter="${key}"${check(filters[key])}>${label}</label>`).join('')}
      <label>Order <select id="board-order"><option value="rank">Official rank</option><option value="scenario"${filters.sort === 'scenario' ? ' selected' : ''}>Scenario net</option></select></label>
      ${button('reset','Reset')}${button('csv','CSV')}</div>`;
  }
  const columns = [['rank','#'],['name','Protocol'],['tvl','TVL'],['change','7d TVL'],['age','Tracked'],
    ['value','Value if issued'],['span','Rank P10–P90'],['decision','Research status']];
  function row(r) {
    return `<tr data-row="${esc(r.slug)}"><td class="rank">${r.rank}</td><td><a href="${link(r)}"><b>${esc(r.name)}</b></a>
      <small>${esc(r.category)}${r.watch ? ' · Watchlist' : ''}${r.flags.includes('Watchlist conflict') ? ' · Conflict' : ''}</small></td>
      <td>${compact(r.tvl_usd)}</td><td>${r.change_7d == null ? '—' : r.change_7d.toFixed(2)+'%'}</td>
      <td>${r.tracking_days == null ? '—' : r.tracking_days+' d'}</td><td class="value">${compact(r.value)}
      ${filters.sort === 'scenario' ? '<small>Scenario '+money(sorters.scenario(r))+'</small>' : ''}</td>
      <td>${band(r)}<small>${esc(r.confidence)} peer support</small></td><td>${badge(r.plan.decision)}
      <small>${r.plan.reviewMinutes} min · ${money(budget(r))} time</small></td><td><div class="tools">
      <button data-save="${esc(r.slug)}" aria-label="Save ${esc(r.name)}" aria-pressed="${saved.has(r.slug)}">${saved.has(r.slug) ? '★' : '☆'}</button>
      <input type="checkbox" data-compare="${esc(r.slug)}" aria-label="Compare ${esc(r.name)}"${check(selected.has(r.slug))}
      ${selected.size >= 2 && !selected.has(r.slug) ? 'disabled' : ''}></div></td></tr>`;
  }
  function results() {
    const rows = matching(), pages = Math.max(1,Math.ceil(rows.length/15));
    filters.page = Math.min(pages,filters.page);
    const part = rows.slice((filters.page-1)*15,filters.page*15);
    document.querySelector('#results').innerHTML = `<div class="resulthead"><strong id="counts" role="status">${rows.length} of ${data.rows.length} protocols</strong>
      <span>${filters.maxSpan !== '' ? 'Rank band width ≤ '+esc(filters.maxSpan)+'. ' : ''}${filters.maxCost !== '' ? 'Review budget ≤ '+money(Number(filters.maxCost)) : ''}</span></div>` +
      (part.length ? `<div class="table-scroll" tabindex="0"><table><thead><tr>${columns.map(([key,label])=>
      `<th scope="col"${filters.sort === key ? ' aria-sort="'+(filters.direction > 0 ? 'ascending' : 'descending')+'"' : ''}><button data-sort="${key}">${label}</button></th>`).join('')}
      <th scope="col">Tools</th></tr></thead><tbody>${part.map(row).join('')}</tbody></table></div>
      <div class="pages">${button('prev','Previous')}<span>Page ${filters.page} of ${pages}</span>${button('next','Next')}</div>` :
      '<p class="empty">No protocols match. Reset the filters to see the full board.</p>');
    document.querySelector('[data-action=prev]')?.toggleAttribute('disabled',filters.page <= 1);
    document.querySelector('[data-action=next]')?.toggleAttribute('disabled',filters.page >= pages);
  }
  function board() {
    main.innerHTML = `<section class="intro"><div><small class="eyebrow">DEFILLAMA SNAPSHOT · ${data.date}</small>
      <h1>Token launch rankings</h1><p>Conditional market-cap proxy · Read-only research</p></div><a href="#method">Inspect evidence →</a></section>
      <div class="stats">${stat('Snapshot reconciled',data.total,data.rows.length+' ranked · complete ledger')}
      ${stat('Watchlist coverage','40 / 40',data.rows.filter(r=>r.flags.includes('Watchlist conflict')).length+' scope conflicts')}
      ${stat('Nested held-out error',data.validation.selected.med.toFixed(2)+'× median','P80 '+data.validation.selected.p80.toFixed(2)+'×')}
      ${stat('Source coverage',data.evidence.rankedReviewed+' / '+data.rows.length,'ranked rows with reviewed material')}</div>
      <section class="panel board" aria-label="Protocol filters and ranks">${toolbar()}<div id="results"></div></section>`;
    results();
  }
  function evidencePanel(r) {
    const e = evidence.get(r.slug);
    return `<details class="panel inset"><summary>Evidence trail · ${esc(e.origin)}</summary>
      <p>${esc(e.basis)}. Family: ${esc(e.family)}.</p><p>${esc(r.reason)}</p>
      <p>Missing: ${esc(e.gaps.join(', ') || 'none of the tracked fields')}.</p>
      <p class="source">${esc(e.source?.url ?? 'No reviewed primary source on file')}</p>
      <p>${esc(e.campaign)}</p><p>Source review date: 2026-12-09; snapshot date: ${data.date}. Product material may postdate the snapshot.</p>
      <pre>${esc(JSON.stringify(rawRows.get(r.slug),null,2))}</pre></details>`;
  }
  let rawRows;
  function detail(r) {
    const t = r.terms;
    main.innerHTML = `<a href="#board">← Rankings</a><section class="intro"><div><small class="eyebrow">RANK ${r.rank} · ${esc(r.category)}</small>
      <h1>${esc(r.name)}</h1><p>${esc(r.reason)}</p></div>${badge(r.plan.decision)}</section><div class="stats">
      ${stat('Sealed TVL',compact(r.tvl_usd),r.tracking_days == null ? 'Tracking date unknown' : r.tracking_days+' days tracked')}
      ${stat('Value if issued',money(r.value),'80% band '+compact(r.low)+'–'+compact(r.high))}
      ${stat('Rank stability',band(r),pct(r.rankBand.top10)+' top-10 resamples')}
      ${stat('Read-only review',r.plan.reviewMinutes+' min',money(budget(r))+' time · $0 cash')}</div>
      <div class="detail-grid"><section class="panel inset"><h2>From snapshot to valuation</h2>
      <p class="formula">USD = round(exp(${[t.alpha,t.slope+' × ln(TVL)',t.sector,...t.features.map(f=>f.term)].map(esc).join(' + ')}))</p>
      <p>${esc(data.validation.model.name)} · ${r.same} nearby sector peers / ${r.peerCount} usable records</p>
      <table class="peers"><thead><tr><th>Nearest peers</th><th>TVL</th><th>Cap</th></tr></thead><tbody>${r.peers.slice(0,4).map(p=>
      `<tr><td>${esc(p.name)}</td><td>${compact(p.tvl)}</td><td>${compact(p.cap)}</td></tr>`).join('')}</tbody></table>
      <p>Without ${esc(r.omitted.slug)}’s family: ${money(r.omitted.value)} (${pct(r.omitted.value/r.value-1)}).</p></section>
      <section class="panel inset"><h2>Protocol research plan</h2><p>${esc(r.plan.evidence)} · ${esc(r.plan.network ?? 'Confirm deployment')} · Recheck in ${r.plan.cadence} days</p>
      <ol class="plan">${r.farm_steps.map(s=>'<li>'+esc(s)+'</li>').join('')}</ol></section></div>
      ${evidencePanel(r)}<section class="panel inset scenario"><h2>Hypothetical reward and cost</h2>
      <p>Cap × allocation × share = illustrative gross. Principal is assumed returned; capital loss is outside this calculation.</p>
      ${inputs(fields,'input',{})}
      <p>${button('scenario-reset','Reset scenario')}</p><div id="scenario-results" aria-live="polite"></div></section>`;
    scenarioPanel(r);
  }
  function scenarioPanel(r) {
    if (!scenarios.has(r.slug)) scenarios.set(r.slug,P.scenarioDefaults(r.plan.reviewMinutes));
    const values = scenarios.get(r.slug), s = P.scenarioValue(r.value,values,r.plan.decision);
    document.querySelectorAll('[data-input]').forEach(el => {
      if (document.activeElement !== el) el.value = values[el.dataset.input] ?? '';
    });
    const cells = [['Fees',money(s.fees)],['Capital cost',money(s.capitalCost)],['Total incl. time',money(s.cost)],
      ['No reward',money(s.zeroReward)],['Break-even allocation × share',s.breakEven == null ? '—' : s.breakEven.toPrecision(3)+'%'],
      ['Gross reward',money(s.gross)],['Net value',money(s.net)],['Net / active hour',money(s.perHour)]];
    const range = P.scenarioRange(r,values);
    document.querySelector('#scenario-results').innerHTML = `<p>${s.missing.length ? 'Insufficient assumptions. Check empty or invalid inputs.' : badge(s.decision)}</p>
      <dl class="calc">${cells.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
      <p>Valuation sensitivity: ${money(range.low.net)} to ${money(range.high.net)} net. ${range.message}</p>`;
  }
  function compare() {
    const rows = [...selected].map(slug=>bySlug.get(slug)).filter(Boolean).sort((a,b)=>a.rank-b.rank);
    main.innerHTML = '<h1>Compare protocols</h1>';
    if (rows.length !== 2) { main.innerHTML += '<p>Select two protocols on Rankings.</p>'; return; }
    const [a,b] = rows, result = globalThis.RadarValuation.compareRanks(a,b);
    main.innerHTML += '<div class="detail-grid">'+rows.map(r=>panel(`<a href="${link(r)}">${esc(r.name)}</a>`,
      `<p class="value">#${r.rank} · ${money(r.value)}</p><p>TVL ${compact(r.tvl_usd)} · Bootstrap ranks ${band(r)}</p>
      <p>${badge(r.plan.decision)} · ${r.plan.reviewMinutes} minutes</p><p>${esc(evidence.get(r.slug).basis)}</p>
      <p>Without largest peer family: ${money(r.omitted.value)}</p>`)).join('')+'</div>'+panel('Can the order reverse?',
      `<p>${result.reversed ? 'The order reverses near '+result.weight.toFixed(4)+'× sector weight.' : 'No reversal over 0× to 2× sector weight.'}
      Rank stability bands ${Math.max(a.rankBand.p10,b.rankBand.p10) <= Math.min(a.rankBand.p90,b.rankBand.p90) ? 'overlap' : 'do not overlap'}.</p>`)+
      panel('Same assumptions, different research costs','<p>Identical allocation, share and fees; time follows each plan. Official ranks stay fixed.</p>'+
      inputs(fields.filter(([k])=>k in pair),'pair',pair)+'<p>'+button('pair-reset','Reset comparison')+'</p><div id="pair-results" aria-live="polite"></div>');
    compareResults(rows);
  }
  function compareResults(rows = [...selected].map(slug=>bySlug.get(slug)).sort((a,b)=>a.rank-b.rank)) {
    const values = rows.map(r=>P.scenarioValue(r.value,{...P.scenarioDefaults(r.plan.reviewMinutes),...pair},r.plan.decision));
    document.querySelector('#pair-results').innerHTML = table(['Protocol','Gross','Cost','No reward','Net','Triage'],rows.map((r,i)=>{
      const s = values[i];
      return [esc(r.name),money(s.gross),money(s.cost),money(s.zeroReward),money(s.net),s.missing.length ? 'Insufficient assumptions' : esc(s.decision)];
    }))+'<p>Break-even share at assumed allocation: '+rows.map((r,i)=>esc(r.name)+': '+
      (pair.allocation > 0 && values[i].breakEven != null ? (values[i].breakEven*100/pair.allocation).toFixed(4)+'%' : 'unknown')).join(' · ')+'.</p>';
  }
  function ledger() {
    main.innerHTML = `<h1>Snapshot reconciliation</h1><p>${data.total} unique slugs · ${esc(data.source)}</p><div class="group-cards">${Object.entries(data.counts).map(([k,v])=>
      `<button data-state="${esc(k)}" aria-pressed="${k === auditGroup}">${esc(k)} <b>${v}</b></button>`).join('')}</div>
      <section class="panel inset"><label>Search ledger <input id="audit-q" value="${esc(auditQ)}"></label>${button('audit-reset','Clear')}<div id="audit-results"></div></section>`;
    ledgerResults();
  }
  function ledgerResults() {
    const rows = data.ledger.filter(r=>(!auditGroup || r.state === auditGroup) && (r.slug+' '+r.name).toLowerCase().includes(auditQ.toLowerCase()));
    document.querySelector('#audit-results').innerHTML = `<p role="status">${rows.length} matches ${esc(auditGroup)}</p>`+
      table(['Slug','State','Reason and gaps'],rows.map(r=>[r.ranked ? '<a href="'+link(r)+'">'+esc(r.slug)+'</a>' : esc(r.slug),
      esc(r.state),esc(r.reason)+'<small>'+esc(evidence.get(r.slug).gaps.join(' · '))+'</small>']));
  }
  function method() {
    const v = data.validation, later = v.cohort;
    const metric = (name,r) => [esc(name),r.n,r.med.toFixed(2),r.p80.toFixed(2),r.rmse.toFixed(2),r.rho?.toFixed(2) ?? '—',pct(r.cover80)];
    main.innerHTML = '<h1>Valuation evidence</h1>'+panel('Evidence boundaries','<ul>'+data.evidence.limits.map(s=>'<li>'+esc(s)+'</li>').join('')+'</ul>'+
      `<p>${data.evidence.rankedReviewed} ranked rows have reviewed sources. Review: 2026-12-09; snapshot: ${data.date}.</p>
      <p>${data.bootstrap.trials} family resamples, seed ${data.bootstrap.seed}. Later cohort ≥ ${later.cutoff}: train ${later.train}, test ${later.test}, family purge ${later.purged}.</p>`)+
      panel('Held-out comparison',table(['Model / test','n','Median ×','P80 ×','Log RMSE','Spearman','80% cover'],[
      metric('Nested selector · clean',v.selected),metric('Later tracking cohort',later.selected),
      metric('Broader priced cohort',data.broaderValidation.selected),...v.metrics.map(r=>metric(r.name,r))]))+
      `<details class="panel inset"><summary>Training membership · ${data.evidence.training.length} priced tokens</summary><p>${data.evidence.training.map(r=>esc(r.slug)+' ['+esc(r.family)+']').join(' · ')}</p></details>`;
  }
  function current() {
    try { return bySlug.get(decodeURIComponent(location.hash.slice(8))); } catch { return undefined; }
  }
  function route() {
    const key = location.hash.slice(1), r = key.startsWith('detail/') ? current() : null;
    if (r) detail(r);
    else if (key === 'compare') compare();
    else if (key === 'audit') ledger();
    else if (key === 'method') method();
    else board();
    document.querySelectorAll('nav a').forEach(a=>a.toggleAttribute('aria-current',a.hash === '#'+(r ? 'board' : key || 'board')));
  }
  function csv() {
    const keys = ['rank','slug','name','tvl_usd','change_7d','tracking_days','implied_value_usd'];
    const cell = v => '"'+(typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? "'" : '')+String(v ?? '').replaceAll('"','""')+'"';
    const rows = matching().map(r=>[...keys.map(k=>r[k]),r.rankBand.p10,r.rankBand.p90,r.plan.decision]);
    const blob = new Blob([[keys.concat('rank_p10','rank_p90','decision'),...rows].map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'token-launch-radar.csv'; a.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  }
  main.addEventListener('input',event=>{
    const el = event.target;
    if (el.dataset.filter) {
      filters[el.dataset.filter] = el.type === 'checkbox' ? el.checked : el.value;
      filters.page = 1; results();
    }
    if (el.id === 'audit-q') { auditQ = el.value; ledgerResults(); }
    if (el.dataset.input) {
      scenarios.get(current().slug)[el.dataset.input] = el.value === '' ? null : el.valueAsNumber;
      scenarioPanel(current());
    }
    if (el.dataset.pair) { pair[el.dataset.pair] = el.value === '' ? null : el.valueAsNumber; compareResults(); }
  });
  main.addEventListener('change',event=>{
    const el = event.target;
    if (el.dataset.compare) {
      if (el.checked && selected.size < 2) selected.add(el.dataset.compare);
      else selected.delete(el.dataset.compare);
      document.querySelector('#compare-count').textContent = selected.size || '';
      document.querySelectorAll('[data-compare]').forEach(box=>{box.disabled = selected.size >= 2 && !box.checked;});
    }
    if (el.id === 'board-order') {
      filters.sort = el.value; filters.direction = el.value === 'scenario' ? -1 : 1;
      filters.page = 1; results();
    }
  });
  main.addEventListener('click',event=>{
    const el = event.target.closest('button');
    if (!el) return;
    const {action,sort,save,state} = el.dataset;
    if (sort) {
      filters.direction = filters.sort === sort ? -filters.direction : ['tvl','value','change','age'].includes(sort) ? -1 : 1;
      filters.sort = sort; filters.page = 1; results();
      document.querySelector('[data-sort="'+sort+'"]').focus();
    }
    if (save) {
      if (saved.has(save)) saved.delete(save); else saved.add(save);
      try { localStorage.setItem('token-radar-saved-v2',JSON.stringify([...saved])); } catch { /* Memory fallback. */ }
      if (filters.saved) results();
      else { el.setAttribute('aria-pressed',String(saved.has(save))); el.textContent = saved.has(save) ? '★' : '☆'; }
    }
    if (state) { auditGroup = auditGroup === state ? '' : state; ledger(); }
    if (action === 'reset') { filters = fresh(); board(); document.querySelector('#q').focus(); }
    if (action === 'csv') csv();
    if (action === 'next' || action === 'prev') {
      filters.page += action === 'next' ? 1 : -1; results();
      (document.querySelector('[data-action="'+action+'"]:not(:disabled)') ?? document.querySelector('.table-scroll')).focus();
    }
    if (action === 'audit-reset') { auditQ = ''; auditGroup = ''; ledger(); document.querySelector('#audit-q').focus(); }
    if (action === 'scenario-reset') {
      const r = current(); scenarios.set(r.slug,P.scenarioDefaults(r.plan.reviewMinutes)); scenarioPanel(r);
    }
    if (action === 'pair-reset') {
      Object.assign(pair,{allocation:null,share:null,hourly:20,entry:0,exit:0}); compare();
    }
  });
  window.addEventListener('hashchange',()=>{
    if (data && location.hash !== '#main') { route(); main.focus({preventScroll:true}); window.scrollTo(0,0); }
  });
  setTimeout(()=>{
    try {
      const {raw,expected} = globalThis.RADAR_INPUT;
      if (!expected?.content) throw new Error('Missing full-content build projection');
      const computed = globalThis.TokenRadar.runRadar(raw);
      const result = globalThis.TokenRadar.verifyProjection(computed,expected);
      if (!result.ok) throw new Error(result.differences.slice(0,6).join(' · '));
      data = computed;
      bySlug = new Map(data.rows.map(r=>[r.slug,r]));
      evidence = new Map(data.evidence.records.map(r=>[r.slug,r]));
      rawRows = new Map(raw.protocols.map(r=>[r.slug,r]));
      saved = new Set([...saved].filter(slug=>bySlug.has(slug)));
      status.textContent = '✓ Recomputed · full content matched';
      status.className = 'positive';
      route();
    } catch (error) {
      status.textContent = 'Verification failed'; status.className = 'negative';
      main.innerHTML = '<h1>Snapshot mismatch</h1><p>'+esc(error.message)+'</p>';
    }
  },0);
})();
