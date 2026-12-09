import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSnapshot, study } from './src/model.ts';
import { research } from './src/research.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const root = fileURLToPath(new URL('.', import.meta.url));
const args = process.argv.slice(2);
function option(name: string, fallback: string) {
  const at = args.indexOf(name);
  if (at >= 0) {
    if (!args[at + 1] || args[at + 1].startsWith('--')) throw new Error('Missing value for ' + name);
    return args[at + 1];
  }
  return args.find(a => a.startsWith(name + '='))?.slice(name.length + 1) ?? fallback;
}

const input = option('--input', process.env.MAKEFUN_INPUT_DIR ?? '/input');
const snapshotPath = resolve(input.toLowerCase().endsWith('.json') ? input : join(input, 'snapshot.json'));
const destination = resolve(option('--output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output'));
const snapshot = parseSnapshot(JSON.parse(readFileSync(snapshotPath, 'utf8')));
const { decisions, estimates, validation } = study(snapshot);
const rows = estimates.map(({ p, d, value, low, high, confidence, same, totalSame, peers, peerValue, curveValue }, n) => {
  const plan = research(p);
  return { slug: p.slug, name: p.name, rank: n + 1, implied_value_usd: value, farm_steps: plan.steps,
    category: p.category, chains: p.chains, tvl_usd: p.tvl, change_7d: p.change, listed_at: p.listed,
    low, high, confidence, risk: plan.risk, watch: d.watch, eligibility: d.note,
    same_category_peers: same, available_category_peers: totalSame, peers, peer_value: peerValue, curve_value: curveValue,
    evidence: plan.evidence, reference: plan.reference, upside: plan.upside, downside: plan.downside };
});
const slugs = new Set(rows.map(r => r.slug));
if (rows.length < 100 || rows.length > 4000 || slugs.size !== rows.length ||
    snapshot.watchlist.some(s => !slugs.has(s)) ||
    rows.some((r, i) => !Number.isInteger(r.implied_value_usd) || r.implied_value_usd <= 0 ||
      (i > 0 && r.implied_value_usd > rows[i - 1].implied_value_usd) ||
      r.farm_steps.length < 3 || r.farm_steps.length > 12 ||
      r.farm_steps.some(step => step.trim().length < 20 || step.trim().length > 600)) ||
    rows[0].implied_value_usd === rows.at(-1)?.implied_value_usd) {
  throw new Error('Generated board violates the official count, coverage, rank or farm-step gate');
}
const ledger = decisions.map(({ p, d }) => ({ slug: p.slug, name: p.name, category: p.category, state: d.state, note: d.note }));
const counts: Record<string, number> = {};
for (const r of ledger) counts[r.state] = (counts[r.state] ?? 0) + 1;
const missing = {
  cap: snapshot.protocols.filter(p => p.cap === null).length,
  gecko: snapshot.protocols.filter(p => p.gecko === null).length,
  symbol: snapshot.protocols.filter(p => p.symbol === null).length,
  listed: snapshot.protocols.filter(p => p.listed === null).length,
  change: snapshot.protocols.filter(p => p.change === null).length,
};
const auditDetails = {
  chains: new Set(snapshot.protocols.flatMap(p => p.chains)).size,
  categories: new Set(snapshot.protocols.map(p => p.category).filter(Boolean)).size,
  withoutTokenSignals: snapshot.protocols.filter(p => !p.gecko && !p.symbol && !p.cap).length,
  tvlUsd: snapshot.protocols.reduce((total,p) => total + p.tvl, 0),
};
const report = { version: '1.0', date: snapshot.date, source: snapshot.source, floor: snapshot.floor,
  total: snapshot.protocols.length, watchCount: snapshot.watchlist.length, counts, missing, auditDetails, validation, rows, ledger };

mkdirSync(destination, { recursive: true });
cpSync(join(root, 'dashboard'), join(destination, 'dashboard'), { recursive: true });
writeFileSync(join(destination, 'board.json'), JSON.stringify({ rows }) + '\n');
// JavaScript data loads from disk without fetch/CORS and stays outside the dossier's source budget.
const data = JSON.stringify(report).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
writeFileSync(join(destination, 'data.js'), 'globalThis.RADAR = ' + data + ';\n');
writeFileSync(join(destination, 'audit.json'), JSON.stringify({ ...report, rows: undefined }, null, 2) + '\n');

// Preview mode only exists for capturing the three actual browser views before the final run.
if (!args.includes('--preview')) {
  const shots = join(root, 'screenshots');
  const names = existsSync(shots) ? readdirSync(shots).filter(name => /^[\w.-]+\.(png|jpe?g)$/i.test(name)) : [];
  if (names.length !== 3) throw new Error('Expected exactly three captured screenshots. Use --preview before capture.');
  cpSync(shots, join(destination, 'screenshots'), { recursive: true });
  const dossier = buildDossier(destination, { text_max_bytes: 65536,
    screenshots: { max: 4, max_bytes: 524288 }, dashboard: { max_files: 400, max_bytes: 4194304 } });
  if (Buffer.byteLength(dossier) > 1572864) throw new Error('Dossier exceeds the official size cap');
  writeFileSync(join(destination, 'dossier.json'), dossier);
}
console.log(JSON.stringify({ total: report.total, ranked: rows.length, watchlist: report.watchCount,
  chosen: validation.metrics[validation.winner].name, training: validation.n, counts,
  peakRssKib: process.resourceUsage().maxRSS, output: destination }));
