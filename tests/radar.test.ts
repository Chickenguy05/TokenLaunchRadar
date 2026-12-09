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
