import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { buildDossier } from '../vendor/makefun-board.ts';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const requireValue = (condition, message) => { if (!condition) throw new Error('Artifact verification: ' + message); };
const decoder = new TextDecoder('utf-8', { fatal:true });

export function readJsonFile(path: string) {
  try { return JSON.parse(decoder.decode(readFileSync(path)).replace(/^\uFEFF/,'')); }
  catch (error) { throw new Error('Invalid UTF-8 JSON at ' + path + ': ' + error.message); }
}

function walk(root: string, prefix = ''): string[] {
  return readdirSync(root, { withFileTypes:true }).flatMap(entry=>{
    const name = prefix+entry.name;
    requireValue(!entry.isSymbolicLink(), 'symlink in output: '+name);
    if (entry.isDirectory()) return walk(join(root,entry.name),name+'/');
    requireValue(entry.isFile(),'non-file in output: '+name);
    return [name];
  }).sort();
}

function boardChecks(board) {
  requireValue(Array.isArray(board?.rows),'board has no rows');
  const rows = board.rows;
  requireValue(rows.length >= 100 && rows.length <= 4000,'board row limit');
  const seen = new Set();
  for (const [i,row] of rows.entries()) {
    requireValue(typeof row.slug === 'string' && /^\S{1,128}$/.test(row.slug) && !seen.has(row.slug),'duplicate or invalid slug');
    seen.add(row.slug);
    requireValue(typeof row.name === 'string' && row.name.trim(),'missing protocol name');
    requireValue(row.rank === i+1,'noncontiguous ranks');
    requireValue(Number.isSafeInteger(row.implied_value_usd) && row.implied_value_usd > 0 &&
      row.implied_value_usd <= 100_000_000_000_000,'invalid board value');
    requireValue(!i || rows[i-1].implied_value_usd >= row.implied_value_usd,'values out of order');
    requireValue(Array.isArray(row.farm_steps) && row.farm_steps.length >= 3 && row.farm_steps.length <= 12 &&
      row.farm_steps.every(s=>typeof s === 'string' && s.trim().length >= 20 && s.trim().length <= 600),'invalid plan');
  }
  requireValue(new Set(rows.map(r=>r.implied_value_usd)).size > 1,'constant valuations');
  return seen;
}

// Verify a saved build without executing data.js, trusting its paths, or contacting
// a service. This detects accidental corruption, not a maliciously replaced manifest.
export function verifyArtifacts(directory: string) {
  const root = resolve(directory);
  const manifest = readJsonFile(join(root,'manifest.json'));
  requireValue(manifest.schema === 'token-radar/build/v1','unsupported manifest');
  requireValue(['preview','submission'].includes(manifest.mode),'unsupported mode');
  requireValue(Array.isArray(manifest.assets),'missing asset list');
  const expected = new Set<string>();
  let bytes = 0;
  for (const asset of manifest.assets) {
    requireValue(typeof asset.path === 'string' && asset.path.split('/').every(part=>
      /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(part)),'unsafe manifest path');
    requireValue(asset.path !== 'manifest.json' && !expected.has(asset.path),'duplicate/self-referential manifest path');
    const path = resolve(root,asset.path);
    requireValue(path.startsWith(root+sep),'manifest path escaped output');
    // Check every ancestor, rather than following a junction to another tree.
    let ancestor = root;
    for (const part of asset.path.split('/')) {
      ancestor = join(ancestor,part);
      requireValue(!lstatSync(ancestor).isSymbolicLink(),'manifest traverses symlink');
    }
    requireValue(lstatSync(path).isFile(),'asset is not a regular file');
    const content = readFileSync(path);
    requireValue(Number.isSafeInteger(asset.bytes) && asset.bytes === content.length,'size mismatch: '+asset.path);
    requireValue(/^[a-f0-9]{64}$/.test(asset.sha256) && digest(content) === asset.sha256,'hash mismatch: '+asset.path);
    expected.add(asset.path);
    bytes += content.length;
  }
  const managed = new Set(['board.json','audit.json','data.js','evidence.js','dashboard','screenshots','dossier.json']);
  const actual = readdirSync(root,{withFileTypes:true}).filter(entry=>managed.has(entry.name)).flatMap(entry=>{
    requireValue(!entry.isSymbolicLink(),'symlink in managed output');
    return entry.isDirectory() ? walk(join(root,entry.name),entry.name+'/') : [entry.name];
  });
  requireValue(actual.length === expected.size && actual.every(name=>expected.has(name)),'unlisted or missing output asset');
  for (const name of ['board.json','audit.json','data.js','evidence.js','dashboard/index.html']) {
    requireValue(expected.has(name),'missing required asset: '+name);
  }
  const boardBytes = readFileSync(join(root,'board.json'));
  requireValue(boardBytes.length <= 8388608,'board exceeds 8 MiB');
  const board = readJsonFile(join(root,'board.json'));
  const slugs = boardChecks(board);
  const audit = readJsonFile(join(root,'audit.json'));
  requireValue(audit.total === manifest.totals.snapshot && board.rows.length === manifest.totals.ranked,'manifest totals differ');
  requireValue(Array.isArray(audit.watchlist) && audit.watchlist.length === manifest.totals.watchlist &&
    audit.watchlist.every(slug=>slugs.has(slug)),'watchlist coverage differs');
  const ledgerSlugs = new Set(audit.ledger.map(row=>row.slug));
  requireValue(ledgerSlugs.size === audit.total && audit.ledger.length === audit.total &&
    [...slugs].every(slug=>ledgerSlugs.has(slug)),'ledger does not reconcile board');
  const dash = manifest.assets.filter(asset=>asset.path.startsWith('dashboard/'));
  requireValue(dash.length <= 400 && dash.reduce((n,asset)=>n+asset.bytes,0) <= 4194304,'dashboard limits exceeded');
  requireValue(dash.some(asset=>asset.path.endsWith('.css')) && dash.some(asset=>asset.path.endsWith('.js')),'missing CSS or JS');
  if (manifest.mode === 'submission') {
    requireValue(expected.has('dossier.json'),'missing dossier');
    const bytes = readFileSync(join(root,'dossier.json'));
    requireValue(bytes.length <= 1572864,'dossier exceeds 1.5 MiB');
    const rebuilt = Buffer.from(buildDossier(root,{text_max_bytes:65536,
      screenshots:{max:4,max_bytes:524288},dashboard:{max_files:400,max_bytes:4194304}}));
    requireValue(bytes.equals(rebuilt),'dossier differs from official helper');
    const dossier = readJsonFile(join(root,'dossier.json'));
    requireValue(!dossier.text.includes('[Cut at '),'dossier source was cut');
    requireValue(dossier.images.length >= 3,'too few screenshots');
  } else {
    requireValue(!expected.has('dossier.json') && ![...expected].some(name=>name.startsWith('screenshots/')),
      'preview carries stale submission artifacts');
  }
  return { assets:expected.size, bytes, mode:manifest.mode, rows:board.rows.length,
    watchlist:audit.watchlist.length, snapshotSha256:manifest.snapshot.sha256 };
}
