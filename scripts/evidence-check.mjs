import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { parseSnapshot, backtest, trainingRows, family, foldOf } from '../src/model.ts';
import '../src/evidence.js';
import '../dashboard/eligibility.js';
import '../dashboard/valuation.js';
import '../dashboard/planning.js';
import '../dashboard/radar.js';

const raw = JSON.parse(readFileSync('.work/token-radar-01-kit/input/snapshot.json', 'utf8'));
const baselinePath = resolve(process.argv[2] ?? '.work/baseline-d516c83/output');
const before = JSON.parse(readFileSync(join(baselinePath, 'board.json'), 'utf8')).rows;
const { runRadar } = globalThis.TokenRadar;
const E = globalThis.RadarEligibility, V = globalThis.RadarValuation;
const current = runRadar(raw);
const same101 = trainingRows(parseSnapshot(raw));
const old = backtest(same101);
const snap = E.parseSnapshot(raw);
const normalized = E.trainingRows(snap, false);
assert.deepEqual(normalized.map(p => p.slug), same101.map(p => p.slug));
const oldBySlug = new Map(same101.map(p => [p.slug, p]));
const legacyFamilies = new Map(normalized.map(p => [p.slug, family(oldBySlug.get(p.slug))]));
const legacyFolds = Array.from({ length: 5 }, (_, i) => normalized.filter(p => foldOf(legacyFamilies.get(p.slug)) === i));
const matched = V.validateModels(normalized, legacyFamilies, false, legacyFolds);

const train = E.trainingRows(snap, true);
const probe = snap.protocols.find(p => p.slug === 'sentora-curator');
const featureChanges = V.fields.map(field => {
  const altered = { ...probe, [field.key === 'width' ? 'chains' : field.key]:
    field.key === 'width' ? [] : 0 };
  const fit = V.fitValuation(train, current.validation.model);
  const extended = V.fitValuation(train, V.models.find(m => m.features.length === 1 && m.features[0] === field.key));
  return { field: field.label, baselineProbe: field.read(probe), alteredProbe: field.read(altered),
    deployedUsd: V.dollars(fit.predict(probe)), afterUsd: V.dollars(fit.predict(altered)),
    experimentalUsd: V.dollars(extended.predict(probe)), experimentalAfterUsd: V.dollars(extended.predict(altered)) };
});

const currentMap = new Map(current.ledger.map(x => [x.slug, x]));
const ranked = new Set(current.rows.map(r => r.slug));
const earlier = new Set(before.map(r => r.slug));
const reduced = before.filter(r => !ranked.has(r.slug)).map(r => currentMap.get(r.slug));
const added = current.rows.filter(r => !earlier.has(r.slug)).map(r => r.slug);
const review18 = before.filter(r => !r.watch && r.tvl_usd >= snap.floor).map(r => {
  const l = currentMap.get(r.slug);
  const source = globalThis.RadarSources[r.slug]?.url ?? null;
  return { slug: r.slug, tvl_usd: r.tvl_usd, state: l.state, reason: l.reason, ranked: l.ranked, source };
});
const scoped = ['saturn', 'reti-pooling', 'plume-vaults'].map(slug => currentMap.get(slug));

function normalizedPlans(rows) {
  const fingerprints = new Map();
  for (const r of rows) {
    const peer = r.peers.find(p => p.same) ?? r.peers[0];
    const normalized = r.farm_steps.slice(1).join(' ').toLowerCase()
      .replaceAll(r.name.toLowerCase(), '<name>').replaceAll(peer.name.toLowerCase(), '<peer>')
      .replace(/[\d.]+/g, '#').replace(/[^\p{L}#<> ]/gu, '').replace(/\s+/g, ' ').trim();
    if (!fingerprints.has(normalized)) fingerprints.set(normalized, []);
    fingerprints.get(normalized).push(r.slug);
  }
  const repeated = [...fingerprints.values()].filter(group => group.length > 1).sort((a,b) => b.length - a.length);
  return { rows: rows.length, unique: fingerprints.size, repeatedRows: repeated.flat().length, largestGroup: repeated[0].length,
    exampleGroups: repeated.slice(0,5) };
}
const plans = normalizedPlans(current.rows);
const confirmed = current.rows.filter(r => r.plan.source);
const low = current.rows.slice(0,10).filter(r => r.confidence === 'Low');
let flip = null;
for (const a of current.rows.slice(0,30)) {
  for (const b of current.rows.slice(a.rank,60)) {
    const analysis = V.compareRanks(a,b);
    if (analysis.reversed) { flip = { a: a.slug, b: b.slug, ...analysis }; break; }
  }
  if (flip) break;
}
const changes = [];
for (const [name, setter] of [
  ['7d = 0', p => { p.change_7d = 0; }],
  ['listed_at = as_of', p => { p.listed_at = raw.as_of; }],
  ['one chain', p => { p.chains = ['Ethereum']; }]
]) {
  const changed = structuredClone(raw);
  changed.protocols.forEach(setter);
  const rebuild = runRadar(changed);
  const lookup = new Map(rebuild.rows.map(r => [r.slug, r]));
  changes.push({ name, model: rebuild.validation.model.name,
    changedValue: current.rows.filter(r => lookup.get(r.slug)?.value !== r.value).length,
    changedRank: current.rows.filter(r => lookup.get(r.slug)?.rank !== r.rank).length });
}

console.log(JSON.stringify({ baseline: { folds: old.folds, selected: old.outer, metrics: old.metrics },
  matched: { metrics: matched.metrics, selected: matched.selected, outer: matched.outer, model: matched.model.name },
  scope: { added, reduced, review18, scoped, confirmed: {
    watch: confirmed.filter(r => r.watch).length, top20: confirmed.filter(r => r.rank <= 20).length,
    missingWatch: current.rows.filter(r => r.watch && !r.plan.source).map(r => r.slug),
    missingTop: current.rows.filter(r => r.rank <= 20 && !r.plan.source).map(r => r.slug)
  } }, featureChanges, changes, flip, plans, lowTop10: low.length }, null, 2));
