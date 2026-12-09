import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, parseSnapshot, study, trainingRows, weightedMedian } from '../src/model.ts';
import { research } from '../src/research.ts';

const file = process.env.RADAR_TEST_SNAPSHOT ?? '.work/token-radar-01-kit/input/snapshot.json';
const raw = JSON.parse(readFileSync(file, 'utf8'));
const s = parseSnapshot(raw);
const w = new Set(s.watchlist);
const idx = new Map(s.protocols.map(p => [p.slug, p]));
const result = study(s);

test('sealed dataset identity and coverage', () => {
  assert.equal(s.protocols.length, 758);
  assert.equal(s.watchlist.length, 40);
  assert.equal(s.date, '2026-11-14');
  assert.equal(result.decisions.length, s.protocols.length);
  assert.ok(s.watchlist.every(slug => result.estimates.some(r => r.p.slug === slug)));
  assert.ok(result.estimates.length >= 100);
});

test('normalizes invalid optional numbers but preserves a true zero', () => {
  const fixture = structuredClone(raw);
  fixture.protocols[0].mcap_usd = -5;
  fixture.protocols[0].change_7d = 0;
  fixture.protocols[0].listed_at = '2026-02-30';
  const p = parseSnapshot(fixture).protocols[0];
  assert.equal(p.cap, null);
  assert.equal(p.change, 0);
  assert.equal(p.listed, null);
});

test('duplicate slugs and malformed watchlist fail closed', () => {
  assert.throws(() => parseSnapshot({ ...raw, protocols: [...raw.protocols, raw.protocols[0]] }), /Duplicate/);
  assert.throws(() => parseSnapshot({ ...raw, watchlist: [...raw.watchlist, 'fake-slug'] }), /unknown/);
});

test('wrappers, strong evidence, ticker ambiguity and watchlist have distinct treatments', () => {
  for (const slug of ['wbtc', 'usdt0']) assert.notEqual(classify(idx.get(slug)!, w, idx).state, 'eligible');
  const base = idx.get('3f')!;
  assert.equal(classify({ ...base, symbol:'X' }, w, idx).state, 'review');
  assert.equal(classify({ ...base, gecko:'id' }, w, idx).state, 'token record');
  assert.match(classify({ ...base, slug:s.watchlist[0], symbol:'X' }, w, idx).note, /manual review/);
  assert.equal(classify({ ...base, category:'Liquid Staking' }, w, idx).state, 'review');
});

test('weighted median disregards an extreme with small weight', () => {
  assert.equal(weightedMedian([{ value: 10000, weight:.02 }, { value: 2, weight: 3 }, { value: 4, weight:1 }]), 2);
});

test('backtest uses five held-out folds and distinct priced tokens', () => {
  const train = trainingRows(s);
  assert.equal(new Set(train.map(p => p.gecko)).size, train.length);
  assert.equal(result.validation.folds.reduce((a,b) => a+b, 0), train.length);
  assert.ok(result.validation.metrics.every(m => m.med >= 1 && m.p80 >= m.med));
  assert.equal(result.validation.outer.n, train.length);
  assert.equal(result.validation.outer.choices.reduce((a,b) => a+b, 0), 5);
  assert.ok(result.validation.outer.coverage > 0 && result.validation.outer.coverage <= 1);
});

test('ranks, intervals and every research plan pass official numeric bounds', () => {
  let previous = Infinity;
  for (const r of result.estimates) {
    assert.ok(r.low <= r.value && r.high >= r.value && r.low >= 1);
    assert.ok(r.value <= previous && Number.isSafeInteger(r.value));
    previous = r.value;
    const plan = research(r.p);
    assert.ok(plan.steps.length >= 3 && plan.steps.length <= 12);
    assert.ok(plan.steps.every(step => step.trim().length >= 20 && step.trim().length <= 600));
    assert.ok(r.peers.length > 0 && r.peers.every(peer => peer.cap > 0));
  }
  assert.ok(new Set(result.estimates.map(r => r.value)).size > 1);
});

test('ordering of source rows does not change estimates or the audit', () => {
  const reversed = { ...raw, protocols: [...raw.protocols].reverse(), watchlist: [...raw.watchlist].reverse() };
  assert.deepEqual(study(parseSnapshot(reversed)), result);
});

import '../src/evidence.js';
import '../dashboard/eligibility.js';
import '../dashboard/valuation.js';
import '../dashboard/planning.js';
import '../dashboard/radar.js';
const engine = globalThis.RadarEligibility;
const offline = globalThis.TokenRadar.runRadar(raw);

test('offline engine reconciles all slugs with explicit scope and retains watch conflicts', () => {
  const ledger = new Map(offline.ledger.map(l => [l.slug, l]));
  assert.equal(ledger.size, 758);
  assert.equal(Object.values(offline.counts).reduce((a, b) => a + b, 0), 758);
  assert.deepEqual(offline.rows.filter(r => r.watch).map(r => r.slug).sort(), raw.watchlist);
  for (const slug of ['wbtc', 'binance-staked-eth', 'usdt0']) assert.equal(ledger.get(slug).ranked, false);
  assert.equal(ledger.get('wbtc').state, 'Wrapped asset');
  assert.equal(ledger.get('binance-staked-eth').state, 'Staking product');
  for (const slug of ['saturn', 'reti-pooling', 'plume-vaults']) {
    assert.ok(ledger.get(slug).flags.includes('Watchlist conflict'));
    assert.ok(ledger.get(slug).ranked);
  }
});

test('version, ticker-only, zero cap and known family have distinct treatments', () => {
  const base = { ...raw.protocols[0], chains: [], symbol: null, gecko_id: null, mcap_usd: null };
  const protocol = (slug, name, extra = {}) => ({ ...base, slug, name, category: 'Lending', ...extra });
  const synthetic = engine.parseSnapshot({ ...raw, watchlist: [], protocols: [
    protocol('curve-root', 'Curve', { mcap_usd: 42, gecko_id: 'curve-token' }),
    protocol('curve-v7', 'Curve v7'),
    protocol('curve-side', 'Curve Service'),
    protocol('ticker', 'Ticker', { symbol: 'TEST', mcap_usd: 0 }),
    protocol('identified', 'Identified', { gecko_id: 'id', mcap_usd: 0, listed_at: '2027-03-01' }),
    protocol('new', 'New', { change_7d: 0, listed_at: raw.as_of, symbol: '-' })
  ] });
  const { ledger } = engine.reconcile(synthetic, {});
  const states = Object.fromEntries(ledger.map(l => [l.slug, l.state]));
  assert.deepEqual(states, { 'curve-root': 'Recorded token with cap', 'curve-side': 'Family review',
    'curve-v7': 'Versioned product', identified: 'Token signal, cap unavailable', new: 'Candidate', ticker: 'Ambiguous ticker only' });
  assert.equal(synthetic.protocols.find(p => p.slug === 'new').age, 0);
  assert.equal(synthetic.protocols.find(p => p.slug === 'new').change, 0);
  assert.equal(synthetic.protocols.find(p => p.slug === 'identified').age, null);
});

test('build projection detects damaged rank, value, group, slug and watchlist', () => {
  const { boardProjection, ledgerProjection, verifyProjection } = globalThis.TokenRadar;
  const good = { board: boardProjection(offline), ledger: ledgerProjection(offline),
    counts: offline.counts, watchlist: offline.watchlist };
  assert.equal(verifyProjection(offline, good).ok, true);
  for (const mutate of [
    p => p.board[0][0] = 'fake',
    p => p.board[0][1]++,
    p => p.board[0][2]++,
    p => p.ledger[0][1] = 'fake',
    p => p.counts.Candidate++,
    p => p.watchlist.pop()
  ]) {
    const copy = structuredClone(good);
    mutate(copy);
    assert.equal(verifyProjection(offline, copy).ok, false);
  }
});

test('strict grouped validation and rank bootstrap are coherent', () => {
  const normalized = engine.parseSnapshot(raw);
  const train = engine.trainingRows(normalized, true);
  const { families } = engine.reconcile(normalized, {});
  const folds = globalThis.RadarValuation.partition(train, families, 5);
  for (const test of folds) {
    const other = new Set(folds.filter(x => x !== test).flat().map(p => families.get(p.slug)));
    assert.ok(test.every(p => !other.has(families.get(p.slug))));
  }
  assert.equal(offline.validation.selected.n, train.length);
  assert.ok(offline.validation.cohort.test > 0 && offline.bootstrap.trials >= 200);
  const { dollars } = globalThis.RadarValuation;
  for (const r of offline.rows) {
    assert.equal(r.implied_value_usd, dollars(r.terms.alpha + r.terms.tvlTerm + r.terms.sector +
      r.terms.features.reduce((sum, f) => sum + f.term, 0)));
    assert.ok(r.low <= r.high && r.rankBand.p10 <= r.rankBand.p90);
    assert.ok(r.rankBand.top10 >= 0 && r.rankBand.top10 <= 1);
    assert.equal(r.plan.cash, 0);
  }
});

test('scenario supports zero capital, zero hours, costly exit, zero reward, missing assumptions and reset', () => {
  const { scenarioDefaults, scenarioValue } = globalThis.RadarPlanning;
  const defaults = scenarioDefaults(0);
  assert.deepEqual(scenarioValue(1000, defaults, 'Wait').missing, ['allocation', 'share']);
  const baseline = scenarioValue(1000, { ...defaults, allocation: 0, share: 0 }, 'Research next');
  assert.equal(baseline.net, 0);
  assert.equal(baseline.perHour, null);
  assert.equal(baseline.decision, 'Wait');
  const high = scenarioValue(1000, { ...defaults, capital: 1200, wait: 365, apr: 5, exit: 300, minutes: 60,
    allocation: 20, share: 50 }, 'Research next');
  assert.equal(high.gross, 100);
  assert.equal(high.capitalCost, 60);
  assert.equal(high.cost, 380);
  assert.equal(high.net, -280);
  assert.equal(high.zeroReward, -380);
  assert.equal(high.perHour, -280);
  assert.equal(high.decision, 'Skip');
  assert.equal(scenarioValue(1000, { ...defaults, exit: null }, 'Wait').cost, undefined);
  assert.deepEqual(scenarioDefaults(0), defaults);
});

test('comparison recomputes an order flip and a no-flip case', () => {
  const { compareRanks } = globalThis.RadarValuation;
  const row = (slug, tvlTerm, sector) => ({ slug, terms: { alpha: 0, tvlTerm, sector, features: [] } });
  const result = compareRanks(row('a', 10, 1), row('b', 10.5, 0));
  assert.equal(result.reversed, true);
  assert.ok(result.weight < .51 && result.weight > .48);
  assert.ok(result.values[0] < result.values[1]);
  assert.equal(compareRanks(row('a',11,.1), row('b',10,0)).reversed, false);
});
