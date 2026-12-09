export type Protocol = {
  slug: string; name: string; category: string | null; chains: string[];
  tvl: number; change: number | null; cap: number | null;
  listed: string | null; gecko: string | null; symbol: string | null;
};
export type Snapshot = { date: string; source: string; floor: number; protocols: Protocol[]; watchlist: string[] };
type Decision = { state: 'eligible' | 'token record' | 'wrapper or bridge' | 'related product' | 'review'; note: string; watch: boolean };
type Weighted = { value: number; weight: number };
const order = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const bound = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const clean = (v: unknown) => typeof v === 'string' && v.trim() && v.trim() !== '-' ? v.trim() : null;
const number = (v: unknown) => {
  const result = (typeof v === 'number' || (typeof v === 'string' && v.trim())) ? Number(v) : NaN;
  return Number.isFinite(result) ? result : null;
};
const nonnegative = (v: unknown) => {
  const n = number(v);
  return n !== null && n >= 0 ? n : null;
};
const date = (v: unknown) => {
  const s = clean(v);
  return s && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0, 10) === s ? s : null;
};

export function parseSnapshot(raw: unknown): Snapshot {
  if (!raw || typeof raw !== 'object') throw new Error('Snapshot must be an object');
  const v = raw as Record<string, unknown>;
  const stamp = date(v.as_of);
  const floor = nonnegative(v.floor_usd);
  if (!stamp || !Array.isArray(v.protocols) || !Array.isArray(v.watchlist) || floor === null) {
    throw new Error('Malformed official snapshot header');
  }
  const rows = new Map<string, Protocol>();
  for (const rawLine of v.protocols) {
    if (!rawLine || typeof rawLine !== 'object') throw new Error('Protocol row must be an object');
    const slug = clean(rawLine.slug);
    const name = clean(rawLine.name);
    const tvl = nonnegative(rawLine.tvl_usd);
    if (!slug || /\s/.test(slug) || slug.length > 128 || !name || tvl === null) {
      throw new Error('Protocol row has an invalid identity or TVL');
    }
    if (rows.has(slug)) throw new Error('Duplicate protocol slug: ' + slug);
    const chains = Array.isArray(rawLine.chains)
      ? rawLine.chains.flatMap((x: unknown) => clean(x) ?? [])
      : [];
    rows.set(slug, {
      slug, name, tvl, category: clean(rawLine.category),
      chains: [...new Set<string>(chains)].sort(order),
      change: number(rawLine.change_7d), cap: nonnegative(rawLine.mcap_usd),
      listed: date(rawLine.listed_at), gecko: clean(rawLine.gecko_id), symbol: clean(rawLine.symbol)
    });
  }
  const watchlist = v.watchlist.map(clean);
  if (watchlist.some(x => !x || !rows.has(x)) || new Set(watchlist).size !== watchlist.length) {
    throw new Error('Watchlist contains duplicate or unknown slugs');
  }
  return { date: stamp, source: clean(v.source) ?? 'Sealed make.fun snapshot', floor,
    protocols: [...rows.values()].sort((a, b) => order(a.slug, b.slug)), watchlist: (watchlist as string[]).sort(order) };
}

const token = (p: Protocol) => Boolean(p.gecko || p.symbol || (p.cap !== null && p.cap > 0));
const version = /\s(?:v\d+(?:\.\d+)?|\d+\.\d+)$/i;
const wrapper = /\b(wrapped|staked|staking)\b/i;
const venue = /^(binance|coinbase|bybit|kraken|bitget|okx|bitfinex|gemini)\b/i;
const excluded = new Set(['bridge', 'canonical bridge', 'cross chain bridge', 'cex']);
const derivative = new Set(['liquid staking', 'liquid restaking', 'restaked btc', 'stablecoin wrapper',
  'staking pool', 'anchor btc', 'decentralized btc']);
// Same-family records still need a known token-bearing reference in this snapshot.
const related: Record<string, string> = {
  'gmx-solana': 'gmx', 'marginfi-lending': 'marginfi', 'kava-mint': 'kava',
  'plasma-one': 'plasma', 'plasma-saving-vaults': 'plasma',
  'plume-vaults': 'plume', 'katana-dex': 'katana', 'katana-pre-launch': 'katana',
  'flying-tulip-ftusd': 'flying-tulip', 'zircuit-staking': 'zircuit',
};

export function classify(p: Protocol, watch: Set<string>, index: Map<string, Protocol>): Decision {
  const isWatch = watch.has(p.slug);
  const category = (p.category ?? '').toLowerCase();
  const parent = index.get(related[p.slug] ?? '');
  let decision: Decision;
  if (token(p)) {
    const fields = [p.gecko && 'CoinGecko ID', p.symbol && 'ticker', p.cap && 'market cap'].filter(Boolean).join(', ');
    decision = p.gecko || (p.cap ?? 0) > 0
      ? { state: 'token record', note: 'Snapshot contains ' + fields + '.', watch: isWatch }
      : { state: 'review', note: 'Ticker only. It could name a receipt or a supported asset. Token status needs a primary source.', watch: isWatch };
  } else if (parent && token(parent)) {
    decision = { state: 'related product', note: 'Related snapshot record ' + parent.slug + ' has token evidence. Review independent scope.', watch: isWatch };
  } else if (excluded.has(category) || venue.test(p.name)) {
    decision = { state: 'wrapper or bridge', note: 'Bridge or exchange classification. Outside this radar’s early-protocol scope.', watch: isWatch };
  } else if (derivative.has(category) || wrapper.test(p.name)) {
    decision = { state: 'review', note: 'Derivative or staking marker. The snapshot cannot distinguish an independent governance token from a receipt.', watch: isWatch };
  } else if (version.test(p.name)) {
    decision = { state: 'related product', note: 'Version marker; separate token and relationship are unverified.', watch: isWatch };
  } else {
    decision = { state: 'eligible', note: 'Neither CoinGecko ID, ticker, nor positive market cap is recorded. Parent and token contract are unavailable.', watch: isWatch };
  }
  return isWatch ? {
    watch: true, state: 'eligible',
    note: 'Official watchlist. ' + (decision.state === 'eligible' ? decision.note : 'Flag for manual review: ' + decision.note)
  } : decision;
}

const log = Math.log;
const quantile = (xs: number[], p: number) => {
  if (!xs.length) throw new Error('Cannot calculate a quantile on an empty sample');
  const values = [...xs].sort((a, b) => a - b);
  const position = (values.length - 1) * p;
  const i = Math.floor(position);
  return values[i] + (values[Math.min(i + 1, values.length - 1)] - values[i]) * (position - i);
};
export function weightedMedian(xs: Weighted[]) {
  const sorted = [...xs].filter(x => x.weight > 0).sort((a, b) => a.value - b.value);
  const half = sorted.reduce((total, x) => total + x.weight, 0) / 2;
  let cumulative = 0;
  for (const x of sorted) {
    cumulative += x.weight;
    if (cumulative >= half) return x.value;
  }
  throw new Error('Weighted median requires positive weights');
}
const x = (p: Protocol) => log(Math.max(1, p.tvl));
const y = (p: Protocol) => log(p.cap!);
const familyRules = [
  ['Compound', 'Euler', 'Spark', 'Aave', 'Morpho', 'Sushi', 'Uniswap', 'Curve', 'PancakeSwap', 'Yearn',
    'Balancer', 'Aptos', 'Pendle', 'Frax', 'Maker', 'Sky', 'Thorchain', 'Velodrome'],
  ['Avalanche', 'Polygon', 'Binance', 'Coinbase', 'Lido', 'Rocket Pool', 'Mantle'],
].flat().map(name => [name.toLowerCase(), new RegExp('^' + name + '\\b', 'i')] as const);
const family = (p: Protocol) => familyRules.find(([, pattern]) => pattern.test(p.name))?.[0] ?? p.gecko ?? p.slug;

export function trainingRows(s: Snapshot) {
  const dedup = new Map<string, Protocol>();
  for (const p of [...s.protocols].sort((a, b) => b.tvl - a.tvl || order(a.slug, b.slug))) {
    if (p.gecko && (p.cap ?? 0) > 0 && p.tvl > 0 && !excluded.has((p.category ?? '').toLowerCase())) {
      if (!dedup.has(p.gecko)) dedup.set(p.gecko, p);
    }
  }
  return [...dedup.values()].sort((a, b) => order(a.slug, b.slug));
}

function fitTrend(train: Protocol[], baseline: number) {
  // Median pair slope is robust to outliers; defer on nearly identical TVL ties.
  const slopes = [];
  for (let i = 0; i < train.length; i++) for (let j = 0; j < i; j++) {
    const dx = x(train[i]) - x(train[j]);
    if (Math.abs(dx) >= 0.65) slopes.push((y(train[i]) - y(train[j])) / dx);
  }
  const beta = slopes.length ? bound(quantile(slopes, 0.5), 0.15, 1.25) : 1;
  return { beta, alpha: train.length ? quantile(train.map(p => y(p) - beta * x(p)), 0.5) : baseline };
}

function chainOverlap(a: Protocol, b: Protocol) {
  if (!a.chains.length || !b.chains.length) return 0;
  return a.chains.filter(c => b.chains.includes(c)).length / new Set([...a.chains, ...b.chains]).size;
}

const modelNames = ['Global median', 'Category shrinkage', 'Similar peers', 'Robust size curve', 'Peer + curve blend'] as const;
export function trainModel(train: Protocol[], useCategory = true) {
  if (train.length < 4) throw new Error('At least four independent token records are needed');
  const ratios = train.map(p => y(p) - x(p));
  const global = quantile(ratios, .5);
  const limits = [quantile(ratios, .025), quantile(ratios, .975)];
  const trend = fitTrend(train, global);
  const groups = new Map<string, { ratio: number; residual: number; n: number }>();
  for (const cat of new Set(train.map(p => p.category ?? ''))) {
    const same = train.filter(p => (p.category ?? '') === cat);
    groups.set(cat, { ratio: quantile(same.map(p => y(p) - x(p)), .5),
      residual: quantile(same.map(p => y(p) - trend.alpha - trend.beta * x(p)), .5), n: same.length });
  }
  return (p: Protocol) => {
    const base = x(p) + global;
    const bucket = useCategory ? groups.get(p.category ?? '') : undefined;
    const shrink = (bucket?.n ?? 0) / ((bucket?.n ?? 0) + 8);
    const cat = base + shrink * ((bucket?.ratio ?? global) - global);
    const curve = trend.alpha + trend.beta * x(p) + shrink * (bucket?.residual ?? 0);
    const cohort = train.map(peer => {
      const same = useCategory && p.category !== null && peer.category === p.category;
      const distance = Math.abs(x(p) - x(peer)) + (same ? 0 : 1.5) - .28 * chainOverlap(p, peer);
      return { peer, same, distance, weight: Math.exp(-Math.max(0, distance) * .8),
        value: bound(y(peer) - x(peer), limits[0], limits[1]) };
    }).sort((a, b) => a.distance - b.distance || order(a.peer.slug, b.peer.slug)).slice(0, 10);
    const peer = x(p) + weightedMedian(cohort);
    return { variants: [base, cat, peer, curve, .5 * (peer + curve)], cohort, sameCount: bucket?.n ?? 0 };
  };
}

function foldOf(key: string) {
  let n = 2166136261;
  for (const ch of key) n = Math.imul(n ^ ch.charCodeAt(0), 16777619) >>> 0;
  return n % 5;
}

function spearman(xs: number[], ys: number[]) {
  const rank = (values: number[]) => {
    const ordered = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
    const ranks: number[] = Array(values.length);
    for (let first = 0; first < ordered.length;) {
      let last = first + 1;
      while (last < ordered.length && ordered[last].v === ordered[first].v) last++;
      for (let k = first; k < last; k++) ranks[ordered[k].i] = (first + last - 1) / 2;
      first = last;
    }
    return ranks;
  };
  const a = rank(xs), b = rank(ys), mid = (a.length - 1) / 2;
  const cross = a.reduce((total, v, i) => total + (v - mid) * (b[i] - mid), 0);
  const norm = (r: number[]) => r.reduce((total, v) => total + (v - mid) ** 2, 0);
  const denominator = Math.sqrt(norm(a) * norm(b));
  return denominator ? cross / denominator : null;
}

function summarize(checks: { actual: number; estimate: number }[]) {
  const errors = checks.map(q => Math.abs(q.actual - q.estimate));
  const n = checks.length;
  return { n, med: Math.exp(quantile(errors, .5)), p80: Math.exp(quantile(errors, .8)),
    meanLogError: errors.reduce((acc, e) => acc + e, 0) / n,
    rmsLogError: Math.sqrt(errors.reduce((acc, e) => acc + e ** 2, 0) / n),
    spearman: spearman(checks.map(r => r.actual), checks.map(r => r.estimate)),
    within2: errors.filter(e => e <= Math.log(2)).length / n,
    within3: errors.filter(e => e <= Math.log(3)).length / n };
}

function groupChecks<T extends { actual: number; estimate: number }>(xs: T[], key: (x: T) => string) {
  return Object.fromEntries([...new Set(xs.map(key))].sort(order).map(k => [k, summarize(xs.filter(x => key(x) === k))]));
}

export function backtest(train: Protocol[]) {
  const residuals: number[][] = modelNames.map(() => []);
  const folds: number[] = [];
  for (let f = 0; f < 5; f++) {
    const test = train.filter(p => foldOf(family(p)) === f);
    const fit = trainModel(train.filter(p => foldOf(family(p)) !== f));
    folds.push(test.length);
    for (const p of test) {
      const masked = { ...p, symbol: null, cap: null, gecko: null };
      fit(masked).variants.forEach((estimate, i) => residuals[i].push(y(p) - estimate));
    }
  }
  const metrics = residuals.map((values, i) => {
    const abs = values.map(Math.abs);
    return { name: modelNames[i], med: Math.exp(quantile(abs, .5)),
      p80: Math.exp(quantile(abs, .8)), signed: Math.exp(quantile(values, .5)),
      objective: quantile(abs, .5) + .25 * quantile(abs, .8),
      low: quantile(values, .1), high: quantile(values, .9) };
  });
  const winner = metrics.reduce((best, m, i) => m.objective < metrics[best].objective ? i : best, 0);
  // Independently evaluate the entire selection/interval procedure. Each outer
  // fold is excluded from choosing the model and from calibrating either bound.
  const audit: { actual: number; estimate: number; category: string; tvlBand: string; incomplete: string }[] = [];
  let inside = 0;
  const choices = modelNames.map(() => 0);
  for (let outer = 0; outer < 5; outer++) {
    const remaining = train.filter(p => foldOf(family(p)) !== outer);
    const test = train.filter(p => foldOf(family(p)) === outer);
    const nested = modelNames.map(() => [] as number[]);
    for (let inner = 0; inner < 5; inner++) {
      if (inner === outer) continue;
      const predict = trainModel(remaining.filter(p => foldOf(family(p)) !== inner));
      for (const p of remaining.filter(p => foldOf(family(p)) === inner)) {
        predict({ ...p, symbol: null, cap: null, gecko: null }).variants
          .forEach((v, i) => nested[i].push(y(p) - v));
      }
    }
    const scores = nested.map(xs => quantile(xs.map(Math.abs), .5) + .25 * quantile(xs.map(Math.abs), .8));
    const selected = scores.reduce((best, score, i) => score < scores[best] ? i : best, 0);
    choices[selected]++;
    const lower = Math.min(0, quantile(nested[selected], .1));
    const upper = Math.max(0, quantile(nested[selected], .9));
    const predict = trainModel(remaining);
    for (const p of test) {
      const fit = predict({ ...p, symbol: null, cap: null, gecko: null });
      const residual = y(p) - fit.variants[selected];
      audit.push({ actual: y(p), estimate: fit.variants[selected], category: p.category ?? 'Unclassified',
        tvlBand: p.tvl < 50e6 ? 'Under $50M' : p.tvl < 500e6 ? '$50M to $500M' : '$500M or more',
        incomplete: !p.listed || p.change === null || !p.symbol ? 'Optional field missing' : 'Optional fields available' });
      const inflation = bandStretch(fit);
      if (residual >= lower * inflation && residual <= upper * inflation) inside++;
    }
  }
  const outer = { ...summarize(audit), coverage: inside / audit.length, choices,
    byCategory: groupChecks(audit, x => x.category), byTvl: groupChecks(audit, x => x.tvlBand),
    byCompleteness: groupChecks(audit, x => x.incomplete) };
  return { metrics, winner, folds, n: train.length, outer };
}

function bandStretch(model: ReturnType<ReturnType<typeof trainModel>>) {
  const same = model.cohort.filter(p => p.same).length;
  const nearest = model.cohort[0].distance;
  const dispersion = Math.abs(model.variants[2] - model.variants[3]);
  return 1 + (same < 2 ? .18 : 0) + (nearest > 2.25 ? .18 : 0) + Math.min(.22, dispersion / 5);
}

export function study(s: Snapshot) {
  const index = new Map(s.protocols.map(p => [p.slug, p]));
  const watch = new Set(s.watchlist);
  const decisions = s.protocols.map(p => ({ p, d: classify(p, watch, index) }));
  const train = trainingRows(s);
  const validation = backtest(train);
  const chosen = validation.metrics[validation.winner];
  const fit = trainModel(train);
  const dollars = (v: number) => Math.round(bound(Math.exp(v), 1, 100_000_000_000_000));
  const estimates = decisions.filter(r => r.d.state === 'eligible').map(({ p, d }) => {
    const model = fit(p);
    const estimate = model.variants[validation.winner];
    const nearest = model.cohort[0];
    const same = model.cohort.filter(c => c.same).length;
    const dispersion = Math.abs(model.variants[2] - model.variants[3]);
    const stretch = bandStretch(model);
    const confidence = same >= 5 && nearest.distance < 1 && dispersion < .8 ? 'High'
      : same >= 2 && nearest.distance < 2.25 && dispersion < 1.8 ? 'Medium' : 'Low';
    return { p, d, value: dollars(estimate), low: dollars(estimate + Math.min(0, chosen.low) * stretch),
      high: dollars(estimate + Math.max(0, chosen.high) * stretch), confidence,
      same, totalSame: model.sameCount, stretch, dispersion,
      peerValue: dollars(model.variants[2]), curveValue: dollars(model.variants[3]),
      peers: model.cohort.slice(0, 5).map(c => ({
        slug: c.peer.slug, name: c.peer.name, category: c.peer.category, tvl: c.peer.tvl,
        cap: c.peer.cap!, multiple: c.peer.cap! / c.peer.tvl, same: c.same,
        weight: c.weight
      })) };
  }).sort((a, b) => b.value - a.value || order(a.p.slug, b.p.slug));
  const sensitivity = (label: string, reFit: ReturnType<typeof trainModel>) => {
    const changed = estimates.map(e => ({ slug: e.p.slug, value: reFit(e.p).variants[validation.winner] }))
      .sort((a, b) => b.value - a.value || order(a.slug, b.slug));
    const overlap = (n: number) => {
      const original = new Set(estimates.slice(0, n).map(e => e.p.slug));
      return changed.slice(0, n).filter(e => original.has(e.slug)).length;
    };
    return { label, top10: overlap(10), top20: overlap(20) };
  };
  const mostValuable = [...train].sort((a, b) => b.cap! - a.cap! || order(a.slug, b.slug))[0];
  const closestPeer = estimates[0]?.peers[0]?.slug;
  const stability = [
    sensitivity('Remove highest market-cap training record', trainModel(train.filter(p => p.slug !== mostValuable.slug))),
    sensitivity('Remove nearest peer of rank 1', trainModel(train.filter(p => p.slug !== closestPeer))),
    sensitivity('Disable category similarity and shrinkage', trainModel(train, false)),
  ];
  return { decisions, estimates, validation: { ...validation, stability } };
}

export { family, foldOf };
