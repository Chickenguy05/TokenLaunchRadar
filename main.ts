import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import './src/evidence.js';
import './dashboard/eligibility.js';
import './dashboard/valuation.js';
import './dashboard/planning.js';
import './dashboard/radar.js';
import { buildDossier } from './vendor/makefun-board.ts';

const { runRadar, boardProjection, ledgerProjection, verifyProjection } = globalThis.TokenRadar;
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
const raw = JSON.parse(readFileSync(snapshotPath, 'utf8'));
const report = runRadar(raw);
const { rows, ...audit } = report;
const slugSet = new Set(rows.map(r => r.slug));
if (rows.length < 100 || rows.length > 4000 || slugSet.size !== rows.length ||
    report.watchlist.some(s => !slugSet.has(s)) || rows[0].value === rows.at(-1).value ||
    rows.some((r, i) => r.rank !== i + 1 || !Number.isSafeInteger(r.value) || r.value <= 0 ||
      r.value > 100_000_000_000_000 || (i > 0 && r.value > rows[i - 1].value) ||
      r.farm_steps.length < 3 || r.farm_steps.length > 12 ||
      r.farm_steps.some(step => step.trim().length < 20 || step.trim().length > 600))) {
  throw new Error('Generated board violates the official count, coverage, rank or farm-step gate');
}
mkdirSync(destination, { recursive: true });
cpSync(join(root, 'dashboard'), join(destination, 'dashboard'), { recursive: true });
cpSync(join(root, 'src/evidence.js'), join(destination, 'evidence.js'));
const boardPath = join(destination, 'board.json');
writeFileSync(boardPath, JSON.stringify({ rows: rows.map(({ plan, ...row }) => {
  const { steps, ...summary } = plan;
  return { ...row, plan: summary };
}) }) + '\n');
const expected = {
  board: boardProjection(JSON.parse(readFileSync(boardPath, 'utf8'))),
  ledger: ledgerProjection(report),
  counts: report.counts,
  watchlist: report.watchlist
};
if (!verifyProjection(report, expected).ok) throw new Error('Board projection mismatch at build');
const data = JSON.stringify({ raw, expected }).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
writeFileSync(join(destination, 'data.js'), 'globalThis.RADAR_INPUT = ' + data + ';\n');
writeFileSync(join(destination, 'audit.json'), JSON.stringify(audit, null, 2) + '\n');

if (!args.includes('--preview')) {
  const shots = join(root, 'screenshots');
  const names = readdirSync(shots).filter(name => /^[\w.-]+\.(png|jpe?g)$/i.test(name));
  if (names.length !== 3) throw new Error('Expected exactly three browser captures.');
  cpSync(shots, join(destination, 'screenshots'), { recursive: true });
  const dossier = buildDossier(destination, { text_max_bytes: 65536,
    screenshots: { max: 4, max_bytes: 524288 }, dashboard: { max_files: 400, max_bytes: 4194304 } });
  const doc = JSON.parse(Buffer.from(dossier).toString('utf8'));
  if (doc.text.includes('[Cut at ')) throw new Error('Dossier cut dashboard source');
  writeFileSync(join(destination, 'dossier.json'), dossier);
}
console.log(JSON.stringify({ total: report.total, ranked: rows.length, watchlist: report.watchlist.length,
  chosen: report.validation.model.name, training: report.validation.n, counts: report.counts,
  peakRssKib: process.resourceUsage().maxRSS, output: destination }));
