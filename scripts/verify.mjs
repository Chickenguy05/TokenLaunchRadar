import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { buildDossier } from '../vendor/makefun-board.ts';
import { verifyArtifacts } from '../src/artifacts.ts';
import '../src/evidence.js';
import '../dashboard/eligibility.js';
import '../dashboard/valuation.js';
import '../dashboard/planning.js';
import '../dashboard/radar.js';

const input = resolve(process.argv[2] ?? '.work/token-radar-01-kit/input/snapshot.json');
const snap = JSON.parse(readFileSync(input, 'utf8'));
const hash = b => createHash('sha256').update(b).digest('hex');
const walk = (path, prefix = '') => readdirSync(path, { withFileTypes:true }).sort((a,b)=>a.name < b.name ? -1 : a.name>b.name?1:0)
  .flatMap(e => e.isDirectory() ? walk(join(path,e.name), prefix+e.name+'/') : [{ name:prefix+e.name, path:join(path,e.name) }]);
const runs = JSON.parse(readFileSync(process.argv[3],'utf8').replace(/^\uFEFF/,''));
assert.equal(runs.length,2);
assert.notEqual(runs[0].output,runs[1].output);
assert.ok(runs.every(r=>r.elapsedMs<120000&&r.peakMiB>0&&r.peakMiB<1024));
const trees = runs.map(({output}) => walk(output).map(({name,path})=>[name,hash(readFileSync(path))]));
assert.deepEqual(trees[0],trees[1], 'Two sandboxed runs must emit byte-identical trees');

const dest = runs[0].output;
for (const run of runs) assert.equal(verifyArtifacts(run.output).mode, 'submission');
const from = file => readFileSync(join(dest,file));
const boardFile = from('board.json');
assert.ok(boardFile.length <= 8*1024*1024);
const parsedBoard = JSON.parse(boardFile.toString());
const {rows} = parsedBoard;
const dataText = from('data.js').toString('utf8').trim();
assert.ok(dataText.startsWith('globalThis.RADAR_INPUT = ') && dataText.endsWith(';'));
const { raw, expected } = JSON.parse(dataText.slice('globalThis.RADAR_INPUT = '.length, -1));
const { runRadar, boardProjection, verifyProjection } = globalThis.TokenRadar;
assert.deepEqual(raw, snap);
assert.deepEqual(expected.board, boardProjection(parsedBoard));
const tamperedBoard = structuredClone(parsedBoard);
tamperedBoard.rows[0].implied_value_usd++;
assert.notDeepEqual(expected.board, boardProjection(tamperedBoard));
assert.equal(verifyProjection(runRadar(raw), expected).ok, true);
const sealed = new Set(snap.protocols.map(p=>p.slug));
const seen = new Set();
assert.ok(rows.length >= 100 && rows.length <= 4000);
for (const [i,r] of rows.entries()) {
  assert.ok(/^\S{1,128}$/.test(r.slug) && !seen.has(r.slug) && sealed.has(r.slug));
  seen.add(r.slug);
  assert.ok(r.name.trim() && r.rank === i+1 && Number.isSafeInteger(r.implied_value_usd));
  assert.ok(r.implied_value_usd > 0 && r.implied_value_usd <= 100_000_000_000_000);
  if (i) assert.ok(rows[i-1].implied_value_usd >= r.implied_value_usd);
  assert.ok(r.farm_steps.length >= 3 && r.farm_steps.length <= 12 &&
    r.farm_steps.every(s=>typeof s==='string'&&s.trim().length>=20&&s.trim().length<=600));
}
assert.ok(snap.watchlist.every(slug=>seen.has(slug)));
assert.ok(rows[0].implied_value_usd!==rows.at(-1).implied_value_usd);

const dash = walk(join(dest,'dashboard'));
const dashBytes = dash.reduce((n,p)=>n+statSync(p.path).size,0);
assert.ok(dash.length <= 400 && dashBytes <= 4194304);
assert.ok(dash.some(f=>f.name==='index.html')&&dash.some(f=>f.name.endsWith('.css'))&&dash.some(f=>f.name.endsWith('.js')));
for (const item of dash) {
  assert.ok(item.name.split('/').every(n => /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(n)));
  const src = readFileSync(item.path,'utf8');
  if (item.name.endsWith('.css')) assert.ok(!/https?:\/\//i.test(src));
  if (item.name.endsWith('.html')) assert.ok(!/=\s*["'][^"']*https?:\/\//i.test(src));
  if (item.name.endsWith('.js')) assert.ok(!/(?:from\s+|import\s*\(|require\s*\()\s*["']https?:/i.test(src));
}
const shots = walk(join(dest,'screenshots')).map(({name,path})=>{
  const b=readFileSync(path);
  assert.match(name,/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/);
  assert.ok(b.length<=524288 && b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])));
  assert.equal(b.toString('ascii',12,16),'IHDR');
  assert.equal(b.toString('ascii', b.length-8, b.length-4),'IEND');
  const w=b.readUInt32BE(16), h=b.readUInt32BE(20);
  assert.ok(Math.max(w,h)<=1440&&Math.min(w,h)>=800);
  return {name,width:w,height:h,bytes:b.length};
});
assert.equal(shots.length,3);
assert.equal(new Set(shots.map(s=>hash(from('screenshots/'+s.name)))).size,3);
const dossier=from('dossier.json');
assert.ok(dossier.length<=1572864);
assert.ok(dossier.equals(Buffer.from(buildDossier(dest,{text_max_bytes:65536}))), 'Official dossier bytes differ');
const doc = JSON.parse(dossier.toString('utf8'));
assert.ok(Buffer.byteLength(doc.text) <= 65536 && !doc.text.includes('[Cut at '));
for (const { name, path } of dash) {
  const source = readFileSync(path, 'utf8').trimEnd();
  assert.ok(doc.text.includes('### ' + name + '\n') && doc.text.includes(source), 'Full source missing: ' + name);
}
for (const name of ['classify', 'validateModels', 'fitValuation', 'rankBootstrap', 'buildPlan', 'scenarioValue', 'verifyProjection']) {
  assert.ok(doc.text.includes('function ' + name + '('), 'Dossier lacks ' + name);
}
for (const shot of doc.images) {
  const image = from('screenshots/' + shot.name);
  assert.equal(shot.sha256, hash(image));
  assert.ok(image.equals(Buffer.from(shot.base64, 'base64')));
}
console.log(JSON.stringify({node:process.version, rows:rows.length, watchlist:snap.watchlist.length,
  runs: runs.map(({elapsedMs,peakMiB})=>({elapsedMs,peakMiB})), identical:trees[0].length,
  dashboardBytes:dashBytes, dossierTextBytes:Buffer.byteLength(doc.text), boardBytes:boardFile.length,
  dossierBytes:dossier.length, dossierSha256:hash(dossier), shots, sha256:Object.fromEntries(trees[0])},null,2));
