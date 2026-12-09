import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs, { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { basename, join, resolve } from 'node:path';
import { build, parseOptions, resolvePaths, validateBoard } from '../main.ts';
import { readJsonFile, verifyArtifacts } from '../src/artifacts.ts';

mkdirSync('.work',{recursive:true});
const work = mkdtempSync(resolve('.work/build-test-'));
const input = resolve('.work/token-radar-01-kit/input');
const raw = readJsonFile(join(input,'snapshot.json'));
const R = globalThis.TokenRadar;
const report = R.runRadar(raw);
const options = output => ({input,output,preview:true});
const expected = () => ({board:R.boardProjection(report),ledger:R.ledgerProjection(report),
  counts:report.counts,watchlist:report.watchlist,content:R.contentProjection(report)});

test('CLI accepts both flag forms and environment defaults, rejects ambiguous arguments',()=>{
  assert.deepEqual(parseOptions(['--input=x','--output','y','--preview'],{}),{input:'x',output:'y',preview:true,help:false});
  assert.equal(parseOptions([],{MAKEFUN_INPUT_DIR:'fixture'}).input,'fixture');
  for (const args of [['--input'],['--input='],['--input','--preview'],['--typo'],['--input=x','--input=y'],
    ['--preview=false'],['--preview','--preview'],['positional']]) assert.throws(()=>parseOptions(args));
});

test('help performs no input read and CLI errors use stderr with nonzero exit',()=>{
  const help = spawnSync(process.execPath,['main.ts','--help'],{encoding:'utf8',env:{...process.env,MAKEFUN_INPUT_DIR:'missing'}});
  assert.equal(help.status,0); assert.match(help.stdout,/Usage:/); assert.equal(help.stderr,'');
  const fail = spawnSync(process.execPath,['main.ts','--outpt=x'],{encoding:'utf8'});
  assert.equal(fail.status,1); assert.equal(fail.stdout,''); assert.match(fail.stderr,/Unknown argument/);
});

test('output overlap protection covers source, ancestors and input directory',()=>{
  for (const path of ['.','..','dashboard/new','src/new',input]) assert.throws(()=>resolvePaths(input,path),/overlap/);
  assert.equal(resolvePaths(input,join(work,'safe')).snapshot,join(input,'snapshot.json'));
});

test('board validator reports identity, ordering and research-plan damage',()=>{
  validateBoard(report,raw);
  for (const damage of [r=>r.rows[0].slug='invented',r=>r.rows[0].rank=2,r=>r.rows[0].implied_value_usd=0,
    r=>r.rows[0].farm_steps=['short'],r=>r.ledger.pop(),r=>r.counts.Candidate++]) {
    const copy = structuredClone(report); damage(copy); assert.throws(()=>validateBoard(copy,raw),/Invalid build/);
  }
});

test('full-content projection catches plan, peer, source, reason and model damage',()=>{
  for (const damage of [r=>r.rows[0].farm_steps[0]+=' Changed',r=>r.rows[0].peers[0].cap++,
    r=>r.rows[0].plan.source.url+='changed',r=>r.ledger[0].reason+=' changed',
    r=>r.validation.selected.med+=.01,r=>r.evidence.records[0].campaign='Guaranteed']) {
    const copy = structuredClone(report); damage(copy);
    assert.equal(R.verifyProjection(copy,expected()).ok,false);
  }
  assert.equal(R.verifyProjection(report,{...expected(),content:null}).ok,false);
  assert.equal(R.verifyProjection(report,{...expected(),board:null}).ok,false);
  assert.equal(R.verifyProjection(report,null).ok,false);
  assert.equal(R.fingerprint({a:1,b:2}),R.fingerprint({b:2,a:1}));
});

test('research evidence covers every slug and distinguishes documentation from campaign claims',()=>{
  assert.equal(report.evidence.records.length,758);
  assert.equal(new Set(report.evidence.records.map(r=>r.slug)).size,758);
  assert.equal(report.evidence.training.length,87);
  for (const row of report.rows) {
    assert.equal(row.plan.budget.identify+row.plan.budget.product+row.plan.budget.exit,row.plan.reviewMinutes);
    assert.equal(row.plan.gates.campaign,'Unverified');
    if (row.plan.gates.blocked) assert.equal(row.plan.decision,'Skip');
    if (!row.plan.network && !row.plan.gates.blocked) assert.equal(row.plan.decision,'Wait');
  }
});

test('changing a candidate TVL recomputes ranks and flags out-of-range support',()=>{
  const fixture = structuredClone(raw);
  const candidate = report.rows.find(row => row.rank > 20 && row.eligibility === 'Candidate');
  assert.ok(candidate);
  fixture.protocols.find(row => row.slug === candidate.slug).tvl_usd = 1e13;
  const rebuilt = R.runRadar(fixture);
  assert.deepEqual(R.ledgerProjection(rebuilt), R.ledgerProjection(report));
  const row = rebuilt.rows.find(row => row.slug === candidate.slug);
  assert.ok(row.value > candidate.value && row.rank < candidate.rank);
  assert.ok(row.outside > 1);
  assert.equal(row.confidence, 'Low');
  assert.equal(row.plan.decision, 'Wait');
  assert.equal(R.verifyProjection(rebuilt,expected()).ok,false);
});

test('scenario rejects overflow and invalid caps without overriding scope blockers',()=>{
  const P = globalThis.RadarPlanning, base = {...P.scenarioDefaults(30),allocation:1,share:1};
  for (const cap of [0,-1,NaN,Infinity]) assert.ok(P.scenarioValue(cap,base,'Research next').missing.length);
  assert.equal(P.scenarioValue(1000000,{...base,capital:Number.MAX_VALUE,apr:100,wait:36500},'Skip').decision,'Skip');
  assert.ok(P.scenarioValue(1e14,{...base,minutes:1e-300,hourly:0},'Research next').missing.length);
  const row = {low:100, value:10000, high:100000, plan:{decision:'Research next'}};
  const range = P.scenarioRange(row,{...base,allocation:100,share:1});
  assert.equal(range.known,true); assert.deepEqual(range.decisions,['Skip','Research next']);
  assert.equal(P.scenarioRange(row,P.scenarioDefaults(30)).known,false);
});

test('staged build retains last good artifacts after malformed UTF-8 input',()=>{
  const output = join(work,'stable');
  build(options(output));
  const before = readFileSync(join(output,'manifest.json'));
  const bad = join(work,'bad.json');
  writeFileSync(bad,Buffer.concat([Buffer.from('{"text":"'),Buffer.from([0xff]),Buffer.from('"}')]));
  assert.throws(()=>build({...options(output),input:bad}),/UTF-8 JSON/);
  assert.deepEqual(readFileSync(join(output,'manifest.json')),before);
  assert.ok(!readdirSync(output).some(name=>name.startsWith('_radar-build-')));
});

test('submission staging creates only grader-readable directories with valid names', t => {
  const output = join(work, 'public-output');
  mkdirSync(output);
  const mkdir = fs.mkdirSync;
  const created = [];
  t.mock.method(fs, 'mkdtempSync', () => assert.fail('Do not create a private directory in the output tree'));
  t.mock.method(fs, 'mkdirSync', (path, options) => {
    if (String(path) !== output) {
      assert.match(basename(String(path)), /^[A-Za-z0-9_][A-Za-z0-9._-]*$/);
      assert.equal(options?.mode, 0o755);
      created.push(path);
    }
    return mkdir(path, options);
  });
  syncBuiltinESMExports();
  try {
    build({ ...options(output), preview: false });
    assert.ok(created.some(path => basename(path) === 'screenshots'));
    assert.ok(!readdirSync(output).some(name => name.includes('radar-build-')));
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  }
});

test('manifest verifier rejects corrupted bytes, unsafe paths and unlisted dashboard files',()=>{
  const output = join(work,'manifest'); build(options(output));
  assert.equal(verifyArtifacts(output).rows,176);
  writeFileSync(join(output,'notes.txt'),'unrelated user file');
  assert.equal(verifyArtifacts(output).watchlist,40);
  const board = join(output,'board.json'), original = readFileSync(board);
  writeFileSync(board,Buffer.concat([original,Buffer.from(' ')]));
  assert.throws(()=>verifyArtifacts(output),/size mismatch/);
  writeFileSync(board,original);
  const manifestPath = join(output,'manifest.json'), manifest = readJsonFile(manifestPath);
  const changed = structuredClone(manifest); changed.assets[0].path='../escape';
  writeFileSync(manifestPath,JSON.stringify(changed));
  assert.throws(()=>verifyArtifacts(output),/unsafe manifest path/);
  writeFileSync(manifestPath,JSON.stringify(manifest));
  writeFileSync(join(output,'dashboard','unexpected.js'),'throw Error("unexpected")');
  assert.throws(()=>verifyArtifacts(output),/unlisted/);
});

test('preview replacement removes stale submission assets and preserves unrelated files',()=>{
  const output = join(work,'preview'); build({...options(output),preview:false});
  writeFileSync(join(output,'keep.txt'),'keep');
  build(options(output));
  assert.equal(verifyArtifacts(output).mode,'preview');
  assert.equal(readFileSync(join(output,'keep.txt'),'utf8'),'keep');
  assert.ok(!readdirSync(output).includes('screenshots'));
  assert.ok(!readdirSync(output).includes('dossier.json'));
});
