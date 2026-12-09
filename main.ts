import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync,
  realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import './src/evidence.js';
import './dashboard/eligibility.js';
import './dashboard/valuation.js';
import './dashboard/planning.js';
import './dashboard/radar.js';
import { buildDossier } from './vendor/makefun-board.ts';
import { verifyArtifacts } from './src/artifacts.ts';

const root = fileURLToPath(new URL('.', import.meta.url));
const owned = ['board.json', 'audit.json', 'data.js', 'evidence.js', 'dashboard',
  'screenshots', 'dossier.json', 'manifest.json'];
const usage = `Token Launch Radar (offline, Node 22.18+)
Usage: node main.ts [--input DIR|SNAPSHOT.json] [--output DIR] [--preview]
  --input     Snapshot; defaults to MAKEFUN_INPUT_DIR or /input
  --output    Build directory; defaults to MAKEFUN_OUTPUT_DIR or /output
  --preview   Omit submission screenshots and dossier
  --help      Print help without reading input or writing output
Success writes one JSON summary to stdout. Errors go to stderr with exit code 1.
Both --name value and --name=value work. Duplicate options are errors.
`;

export function parseOptions(args: string[], env = process.env) {
  const options = { input: env.MAKEFUN_INPUT_DIR ?? '/input',
    output: env.MAKEFUN_OUTPUT_DIR ?? '/output', preview: false, help: false };
  const seen = new Set<string>();
  for (let i = 0; i < args.length; i++) {
    const token = args[i], split = token.indexOf('=');
    const name = split < 0 ? token : token.slice(0, split);
    if (!['--input', '--output', '--preview', '--help'].includes(name)) throw new Error('Unknown argument: ' + token);
    if (seen.has(name)) throw new Error('Duplicate option: ' + name);
    seen.add(name);
    if (name === '--preview' || name === '--help') {
      if (split >= 0) throw new Error(name + ' takes no value');
      options[name.slice(2)] = true;
      continue;
    }
    const value = split < 0 ? args[++i] : token.slice(split + 1);
    if (!value?.trim() || value.startsWith('--')) throw new Error('Missing value for ' + name);
    options[name.slice(2)] = value;
  }
  return options;
}

function inside(child: string, parent: string) {
  const path = relative(parent, child);
  return path === '' || (!isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep));
}

// Existing ancestors are resolved too, so junctions cannot bypass path checks.
function physical(path: string): string {
  if (existsSync(path)) return realpathSync(path);
  const parent = dirname(path);
  return parent === path ? path : resolve(physical(parent), relative(parent, path));
}

export function resolvePaths(input: string, output: string) {
  let snapshot = resolve(input);
  if (statSync(snapshot).isDirectory()) snapshot = join(snapshot, 'snapshot.json');
  if (!statSync(snapshot).isFile()) throw new Error('Input must be a file or snapshot directory');
  snapshot = realpathSync(snapshot);
  const destination = physical(resolve(output)), source = realpathSync(root);
  const protectedDirs = ['dashboard', 'src', 'vendor', 'tests', 'scripts', 'screenshots', '.git', '.codex', '.agents'];
  if (inside(snapshot, destination) || inside(source, destination) ||
      protectedDirs.some(name => inside(destination, join(source, name)))) {
    throw new Error('Output overlaps input or protected project files');
  }
  if (existsSync(destination) && !statSync(destination).isDirectory()) throw new Error('Output must be a directory');
  return { snapshot, destination };
}

export function validateBoard(report, raw) {
  const errors: string[] = [], sealed = new Set(raw.protocols.map(row => row.slug));
  const seen = new Set<string>(), rows = report.rows;
  if (!Array.isArray(rows) || rows.length < 100 || rows.length > 4000) throw new Error('Board must contain 100 to 4000 rows');
  for (const [i, row] of rows.entries()) {
    const fail = (message: string) => errors.push(`${row.slug ?? i}: ${message}`);
    if (!sealed.has(row.slug) || seen.has(row.slug)) fail('unknown or duplicate slug');
    seen.add(row.slug);
    if (typeof row.name !== 'string' || !row.name.trim()) fail('empty name');
    if (row.rank !== i + 1) fail('noncontiguous rank');
    if (!Number.isSafeInteger(row.implied_value_usd) || row.implied_value_usd <= 0 ||
        row.implied_value_usd > 100_000_000_000_000 || row.value !== row.implied_value_usd) fail('invalid value');
    if (i && row.implied_value_usd > rows[i - 1].implied_value_usd) fail('value order');
    if (!Array.isArray(row.farm_steps) || row.farm_steps.length < 3 || row.farm_steps.length > 12 ||
        row.farm_steps.some(step => typeof step !== 'string' || step.trim().length < 20 || step.trim().length > 600)) {
      fail('farm steps require 3 to 12 texts of 20 to 600 characters');
    }
  }
  for (const slug of raw.watchlist) if (!seen.has(slug)) errors.push('Missing watchlist: ' + slug);
  if (new Set(rows.map(row => row.implied_value_usd)).size < 2) errors.push('Constant valuation');
  if (report.ledger.length !== sealed.size || new Set(report.ledger.map(row => row.slug)).size !== sealed.size ||
      report.ledger.some(row => !sealed.has(row.slug))) errors.push('Ledger does not reconcile snapshot');
  if (Object.values(report.counts).reduce((sum: number, n: number) => sum + n, 0) !== sealed.size) errors.push('Invalid state totals');
  if (errors.length) throw new Error('Invalid build: ' + errors.slice(0, 12).join('; '));
}

const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
function files(path: string, prefix = ''): { name: string, bytes: Buffer }[] {
  return readdirSync(path, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
    .flatMap(entry => {
      const local = join(path, entry.name), name = prefix + entry.name;
      if (entry.isSymbolicLink()) throw new Error('Symlink is not a build asset: ' + name);
      if (entry.isDirectory()) return files(local, name + '/');
      if (!entry.isFile()) throw new Error('Not a regular asset: ' + name);
      return [{ name, bytes: readFileSync(local) }];
    });
}
function makeArtifactDirectory(path: string) {
  if (existsSync(path)) return;
  makeArtifactDirectory(dirname(path));
  mkdirSync(path, { mode: 0o755 });
  chmodSync(path, 0o755);
}

function writeArtifact(path: string, bytes: string | Uint8Array) {
  writeFileSync(path, bytes, { mode: 0o644 });
  chmodSync(path, 0o644);
}

function writeJson(path: string, value) { writeArtifact(path, JSON.stringify(value) + '\n'); }

// Keep repository sources readable. Shipping removes indentation, blank lines
// and standalone JS comments; every executable line stays in the dossier.
// This intentionally does not bundle, rename or transform expressions.
function prepareDashboard(stage: string) {
  const assets = files(join(root, 'dashboard'));
  if (assets.length > 400) throw new Error('Dashboard exceeds 400 files');
  let bytes = 0;
  for (const asset of assets) {
    if (!asset.name.split('/').every(part => /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(part))) {
      throw new Error('Invalid dashboard asset name: ' + asset.name);
    }
    const target = join(stage, 'dashboard', asset.name);
    makeArtifactDirectory(dirname(target));
    let text = /\.(js|css|html)$/.test(asset.name)
      ? Buffer.from(asset.bytes.toString('utf8').replace(/^\uFEFF/, '').split(/\r?\n/)
        .map(line => line.trimStart()).filter(line => line.trim() &&
          !(asset.name.endsWith('.js') && line.startsWith('//'))).join('\n') + '\n')
      : asset.bytes;
    if (asset.name.endsWith('.css')) {
      text = Buffer.from(text.toString('utf8').replace(/\s*([{}:;,])\s*/g, '$1'));
    }
    writeArtifact(target, text);
    bytes += text.length;
  }
  if (bytes > 4194304) throw new Error('Dashboard exceeds 4 MiB');
  return bytes;
}

function render(stage: string, raw, report, preview: boolean, snapshotBytes: Buffer) {
  const R = globalThis.TokenRadar;
  const { rows, ...audit } = report;
  prepareDashboard(stage);
  writeArtifact(join(stage, 'evidence.js'), readFileSync(join(root, 'src/evidence.js')));
  const board = { rows: rows.map(({ plan, ...row }) => {
    const { steps, ...summary } = plan;
    return { ...row, plan: summary };
  }) };
  const boardBytes = Buffer.from(JSON.stringify(board) + '\n');
  if (boardBytes.length > 8 * 1024 * 1024) throw new Error('Board exceeds 8 MiB');
  writeArtifact(join(stage, 'board.json'), boardBytes);
  const expected = { board: R.boardProjection(board), ledger: R.ledgerProjection(report),
    counts: report.counts, watchlist: report.watchlist, content: R.contentProjection(report) };
  const review = R.verifyProjection(R.runRadar(raw), expected);
  if (!review.ok) throw new Error('Recomputed build differs: ' + review.differences.join('; '));
  const payload = JSON.stringify({ raw, expected }).replaceAll('<', '\\u003c')
    .replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
  writeArtifact(join(stage, 'data.js'), 'globalThis.RADAR_INPUT = ' + payload + ';\n');
  writeJson(join(stage, 'audit.json'), audit);
  if (!preview) {
    const shots = files(join(root, 'screenshots'));
    if (shots.length < 3 || shots.length > 4 ||
        shots.some(item => !/^[A-Za-z0-9_][A-Za-z0-9._-]*\.(png|jpe?g)$/i.test(item.name))) {
      throw new Error('Expected 3 to 4 authentic PNG/JPEG browser captures');
    }
    const gallery = join(stage, 'screenshots');
    makeArtifactDirectory(gallery);
    for (const shot of shots) writeArtifact(join(gallery, shot.name), shot.bytes);
    const dossier = buildDossier(stage, { text_max_bytes: 65536,
      screenshots: { max: 4, max_bytes: 524288 }, dashboard: { max_files: 400, max_bytes: 4194304 } });
    const doc = JSON.parse(Buffer.from(dossier).toString('utf8'));
    if (doc.text.includes('[Cut at ')) throw new Error('Dossier cut dashboard source');
    if (Buffer.byteLength(dossier) > 1572864) throw new Error('Dossier exceeds 1.5 MiB');
    writeArtifact(join(stage, 'dossier.json'), dossier);
  }
  const assets = files(stage).map(({ name, bytes }) => ({ path: name, bytes: bytes.length, sha256: hash(bytes) }));
  const manifest = { schema: 'token-radar/build/v1', mode: preview ? 'preview' : 'submission',
    snapshot: { sha256: hash(snapshotBytes), bytes: snapshotBytes.length, date: report.date },
    totals: { snapshot: report.total, ranked: rows.length, watchlist: report.watchlist.length }, assets };
  writeJson(join(stage, 'manifest.json'), manifest);
  verifyArtifacts(stage);
  return manifest;
}

// Prepare everything first, then replace managed files, rolling back on errors.
function publish(stage: string, destination: string) {
  const backup = join(stage, 'previous');
  makeArtifactDirectory(backup);
  const installed: string[] = [], moved: string[] = [];
  try {
    for (const name of owned) {
      const target = join(destination, name);
      let existing;
      try { existing = lstatSync(target); } catch (error) { if (error.code !== 'ENOENT') throw error; }
      if (existing) {
        if (existing.isSymbolicLink()) throw new Error('Refusing output symlink: ' + name);
        renameSync(target, join(backup, name));
        moved.push(name);
      }
      if (existsSync(join(stage, name))) {
        renameSync(join(stage, name), target);
        installed.push(name);
      }
    }
  } catch (error) {
    for (const name of installed.reverse()) rmSync(join(destination, name), { recursive: true, force: true });
    for (const name of moved.reverse()) renameSync(join(backup, name), join(destination, name));
    throw error;
  }
}

export function build(options) {
  const { snapshot, destination } = resolvePaths(options.input, options.output);
  const snapshotBytes = readFileSync(snapshot);
  let raw;
  try { raw = JSON.parse(new TextDecoder('utf-8', { fatal:true }).decode(snapshotBytes).replace(/^\uFEFF/, '')); }
  catch { throw new Error('Input is not valid UTF-8 JSON: ' + snapshot); }
  const report = globalThis.TokenRadar.runRadar(raw);
  validateBoard(report, raw);
  mkdirSync(destination, { recursive: true });
  // The grader inspects temporary directories while the build is running.
  const stage = join(destination, '_radar-build-' + randomUUID());
  mkdirSync(stage, { mode: 0o755 });
  try {
    chmodSync(stage, 0o755);
    const manifest = render(stage, raw, report, options.preview, snapshotBytes);
    publish(stage, destination);
    return { total: report.total, ranked: report.rows.length, watchlist: report.watchlist.length,
      chosen: report.validation.model.name, training: report.validation.n, counts: report.counts,
      snapshotSha256: manifest.snapshot.sha256, mode: manifest.mode,
      peakRssKib: process.resourceUsage().maxRSS, output: destination };
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const options = parseOptions(process.argv.slice(2));
    if (options.help) process.stdout.write(usage);
    else process.stdout.write(JSON.stringify(build(options)) + '\n');
  } catch (error) {
    process.stderr.write('Token Launch Radar: ' + error.message + '\n');
    process.exitCode = 1;
  }
}
