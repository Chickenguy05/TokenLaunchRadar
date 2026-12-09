(() => {
  const order = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  const clean = value => typeof value === 'string' && value.trim() && value.trim() !== '-' ? value.trim() : null;
  const number = value => typeof value === 'number' && Number.isFinite(value) ? value : null;
  const nonnegative = value => number(value) !== null && value >= 0 ? value : null;
  const day = value => {
    const key = clean(value);
    return key && /^\d{4}-\d{2}-\d{2}$/.test(key) && Number.isFinite(Date.parse(key)) &&
      new Date(key).toISOString().slice(0, 10) === key ? key : null;
  };

  function parseSnapshot(raw) {
    if (!raw || !day(raw.as_of) || !Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist) ||
      nonnegative(raw.floor_usd) === null) throw new Error('Malformed snapshot header');
    const date = day(raw.as_of);
    const seen = new Set();
    const protocols = raw.protocols.map(row => {
      const slug = clean(row?.slug), name = clean(row?.name), tvl = nonnegative(row?.tvl_usd);
      if (!slug || !name || /\s/.test(slug) || slug.length > 128 || !Number.isSafeInteger(tvl)) {
        throw new Error('Invalid protocol identity or TVL');
      }
      if (seen.has(slug)) throw new Error('Duplicate protocol slug: ' + slug);
      seen.add(slug);
      const listed = day(row.listed_at);
      return { slug, name, tvl, category: clean(row.category),
        chains: [...new Set((Array.isArray(row.chains) ? row.chains : []).map(clean).filter(Boolean))].sort(order),
        change: number(row.change_7d), cap: nonnegative(row.mcap_usd),
        listed: listed && listed <= date ? listed : null, gecko: clean(row.gecko_id), symbol: clean(row.symbol),
        age: listed && listed <= date ? (Date.parse(date) - Date.parse(listed)) / 86400000 : null };
    }).sort((a, b) => order(a.slug, b.slug));
    const watchlist = raw.watchlist.map(clean).sort(order);
    if (watchlist.some(slug => !seen.has(slug)) || new Set(watchlist).size !== watchlist.length) {
      throw new Error('Watchlist contains duplicate or unknown slugs');
    }
    return { date, floor: raw.floor_usd, source: clean(raw.source), protocols, watchlist };
  }

  const version = /(?:\s|[-_])(?:v\d+(?:\.\d+)?|\d+\.\d+)$/i;
  const venue = /^(binance|coinbase|bybit|kraken|bitget|okx|bitfinex|gemini)\b/i;
  const wrapped = /\bwrapped\b/i;
  const staked = /\b(staked|staking)\b/i;
  const bridges = new Set(['bridge', 'canonical bridge', 'cross chain bridge']);
  const wrappers = new Set(['restaked btc', 'stablecoin wrapper', 'anchor btc', 'decentralized btc']);
  const staking = new Set(['liquid staking', 'liquid restaking', 'staking pool']);
  const knownWrappers = new Set(['wbtc', 'usdt0']); // Named in the kit as examples of existing-asset products.
  const category = p => (p.category ?? '').toLowerCase();
  const hasCap = p => p.cap !== null && p.cap > 0;
  const hasToken = p => Boolean(hasCap(p) || p.gecko || p.symbol);
  const categoryKind = p => {
    const kind = category(p);
    if (wrappers.has(kind) || wrapped.test(p.name) || knownWrappers.has(p.slug)) return 'Wrapped asset';
    if (staking.has(kind) || staked.test(p.name)) return 'Staking product';
    if (bridges.has(kind)) return 'Bridge';
    if (kind === 'cex' || venue.test(p.name)) return 'Exchange';
    if (version.test(p.name) || version.test(p.slug)) return 'Versioned product';
    return null;
  };

  // Family keys partition records. A grouping does not assert ownership.
  const branded = /^(compound|euler|spark|aave|morpho|sushi|uniswap|curve|pancakeswap|yearn|balancer|aptos|pendle|frax|maker|sky|thorchain|velodrome|avalanche|polygon|binance|coinbase|lido|rocket pool|mantle|gmx|marginfi|kava|plasma|plume|katana|flying tulip|zircuit|figure markets|nado|solv|cian|mellow|ipor|loopscale|defi saver|polymarket|theo network|avant)\b/i;
  function familyKey(p) {
    const name = p.name.match(branded)?.[0].toLowerCase();
    if (name === 'maker' || name === 'sky') return 'maker-sky';
    return name?.replaceAll(' ', '-') ?? p.gecko ?? p.slug.replace(version, '');
  }

  function familyIndex(protocols) {
    const parent = new Map();
    function root(key) {
      if (!parent.has(key)) parent.set(key, key);
      if (parent.get(key) !== key) parent.set(key, root(parent.get(key)));
      return parent.get(key);
    }
    for (const p of protocols) {
      const family = root(familyKey(p)), slug = root(p.slug);
      if (family !== slug) parent.set(slug, family);
      if (p.gecko) {
        const token = root('token:' + p.gecko);
        if (token !== family) parent.set(token, family);
      }
    }
    return new Map(protocols.map(p => [p.slug, root(p.slug)]));
  }

  function classify(p, context) {
    const watch = context.watch.has(p.slug);
    const flags = [];
    const signals = [hasCap(p) && 'positive market cap', p.gecko && 'CoinGecko ID', p.symbol && 'ticker'].filter(Boolean);
    const kind = categoryKind(p);
    const siblings = context.members.get(context.families.get(p.slug))
      .filter(other => other.slug !== p.slug && (hasCap(other) || other.gecko));
    const evidence = context.sources[p.slug] ?? null;
    if (kind) flags.push(kind);
    if (p.cap === 0) flags.push('Reported cap is zero');
    if (p.change === null) flags.push('7d missing');
    if (p.age === null) flags.push('Tracking age missing');
    if (!p.chains.length) flags.push('Network missing');
    if (siblings.length) flags.push('Priced or identified same-family record');
    if (evidence?.scope) flags.push('Documented product scope');
    let state, reason;
    if (kind) {
      state = kind;
      reason = 'Category, name or kit example indicates a ' + kind.toLowerCase() + '.';
    } else if (hasCap(p)) {
      state = 'Recorded token with cap';
      reason = 'Snapshot fields: ' + signals.join(', ') + '.';
    } else if (p.gecko) {
      state = 'Token signal, cap unavailable';
      reason = 'CoinGecko ID is recorded without a positive market cap.';
    } else if (p.symbol) {
      state = 'Ambiguous ticker only';
      reason = 'Ticker alone may denote a receipt, an asset or an independent token.';
    } else if (evidence?.scope) {
      state = 'Documented product scope';
      reason = evidence.scope;
    } else if (siblings.length) {
      state = 'Family review';
      reason = 'Family match to ' + siblings.map(other => other.slug).join(', ') +
        '. parentProtocol and separate launch scope are unknown.';
    } else {
      state = 'Candidate';
      reason = 'No ID, ticker or positive cap recorded. Parent and token status unverified.';
    }
    if (signals.length && kind) flags.push('Snapshot fields: ' + signals.join(', '));
    if (watch && state !== 'Candidate') flags.push('Watchlist conflict');
    if (p.tvl >= context.floor && !watch) flags.push('At or above floor, outside watchlist');
    return { slug: p.slug, name: p.name, category: p.category, state, flags, reason,
      watch, ranked: watch || state === 'Candidate', family: context.families.get(p.slug) };
  }

  function reconcile(snapshot, sources) {
    const families = familyIndex(snapshot.protocols);
    const members = new Map();
    for (const p of snapshot.protocols) {
      const group = families.get(p.slug);
      if (!members.has(group)) members.set(group, []);
      members.get(group).push(p);
    }
    const context = { families, members, sources, floor: snapshot.floor, watch: new Set(snapshot.watchlist) };
    const ledger = snapshot.protocols.map(p => classify(p, context));
    const counts = {};
    for (const row of ledger) counts[row.state] = (counts[row.state] ?? 0) + 1;
    return { ledger, counts, families };
  }

  function trainingRows(snapshot, cleaner) {
    const rows = new Map();
    for (const p of [...snapshot.protocols].sort((a, b) => b.tvl - a.tvl || order(a.slug, b.slug))) {
      const kind = category(p);
      if (!p.gecko || !hasCap(p) || p.tvl <= 0 || bridges.has(kind) || kind === 'cex') continue;
      if (cleaner && ['Wrapped asset', 'Staking product', 'Exchange'].includes(categoryKind(p))) continue;
      if (!rows.has(p.gecko)) rows.set(p.gecko, p);
    }
    return [...rows.values()].sort((a, b) => order(a.slug, b.slug));
  }

  globalThis.RadarEligibility = { parseSnapshot, familyKey, reconcile, classify, trainingRows, order, hasToken };
})();
