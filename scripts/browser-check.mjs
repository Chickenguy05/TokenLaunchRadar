import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const output = resolve(process.argv[2] ?? 'out');
const capture = process.argv.includes('--capture');
const chrome = process.env.RADAR_CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const root = pathToFileURL(join(output, 'dashboard/index.html')).href;
const { rows } = JSON.parse(readFileSync(join(output, 'board.json'), 'utf8'));
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
const smallUsd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 2 });
mkdirSync('.work', { recursive: true });
const session = mkdtempSync(resolve('.work/chrome-'));
const browser = spawn(chrome, ['--headless=new', '--no-sandbox', '--remote-debugging-pipe', '--disable-background-networking',
  '--disable-component-update', '--disable-sync', '--disable-extensions', '--no-first-run',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost', '--user-data-dir=' + session, 'about:blank'],
{ windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
const errors = [], remote = [];
let id = 0, statusBuffer = '';
const pending = new Map();
const inbound = browser.stdio[4], outbound = browser.stdio[3];
inbound.setEncoding('utf8');
inbound.on('data', chunk => {
  statusBuffer += chunk;
  for (let end; (end = statusBuffer.indexOf('\0')) >= 0;) {
    const packet = JSON.parse(statusBuffer.slice(0, end));
    statusBuffer = statusBuffer.slice(end + 1);
    if (packet.id) {
      const waiter = pending.get(packet.id);
      if (waiter) (packet.error ? waiter.fail : waiter.ok)(packet.error ?? packet.result);
      pending.delete(packet.id);
    }
    if (packet.method === 'Runtime.exceptionThrown') errors.push(packet.params.exceptionDetails.exception?.description ?? packet.params.exceptionDetails.text);
    if (packet.method === 'Log.entryAdded' && packet.params.entry.level === 'error') errors.push(packet.params.entry.text);
    if (packet.method === 'Runtime.consoleAPICalled' && packet.params.type === 'error') errors.push(packet.params.args);
    if (packet.method === 'Network.requestWillBeSent' && /^https?:/.test(packet.params.request.url)) remote.push(packet.params.request.url);
  }
});
function send(method, params = {}, sessionId) {
  return new Promise((ok, fail) => {
    const n = ++id;
    const timer = setTimeout(() => { pending.delete(n); fail(new Error('Chrome timed out: ' + method)); }, 30000);
    const settle = next => value => { clearTimeout(timer); next(value); };
    pending.set(n, { ok: settle(ok), fail: settle(fail) });
    outbound.write(JSON.stringify({ id: n, method, params, sessionId }) + '\0');
  });
}
try {
  const { targetInfos } = await send('Target.getTargets');
  const targetId = targetInfos.find(target => target.type === 'page').targetId;
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const call = (method, params) => send(method, params, sessionId);
  async function evaluate(expression) {
    const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? expression);
    return result.result.value;
  }
  async function waitFor(expression) {
    for (let n = 0; n < 150; n++) {
      if (await evaluate(expression)) return;
      await delay(35);
    }
    throw new Error('Timed out: ' + expression + '\nPage: ' + await content('main') + '\nErrors: ' + JSON.stringify(errors));
  }
  const element = css => 'document.querySelector(' + JSON.stringify(css) + ')';
  const content = css => evaluate(element(css) + '?.textContent');
  const hit = css => evaluate(element(css) + '.click()');
  const change = (css, value) => evaluate('(()=>{const e=' + element(css) + ';e.value=' + JSON.stringify(value) +
    ';e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));})()');
  const route = async (path, css) => {
    await evaluate('location.hash=' + JSON.stringify(path));
    await waitFor('Boolean(' + element(css) + ')');
  };
  const viewport = (width, height, mobile = false) => call('Emulation.setDeviceMetricsOverride',
    { width, height, deviceScaleFactor: 1, mobile });
  async function screenshot(name) {
    const image = await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, fromSurface: true });
    writeFileSync(join(shotDirectory, name), Buffer.from(image.data, 'base64'));
  }
  async function open(url) {
    await call('Page.navigate', { url });
    await waitFor('location.href===' + JSON.stringify(url) + ' && document.readyState==="complete"');
  }
  const shotDirectory = resolve(process.env.RADAR_SCREENSHOTS ?? 'screenshots');
  if (capture) mkdirSync(shotDirectory, { recursive: true });
  await Promise.all(['Page.enable', 'Runtime.enable', 'Network.enable', 'Log.enable'].map(method => call(method)));
  await call('Network.setBlockedURLs', { urls: ['http://*', 'https://*', 'ws://*', 'wss://*'] });
  await viewport(1440, 900);
  await open(root);
  await waitFor('document.querySelector("#verification")?.textContent.includes("matched")');
  assert.equal(await content('#counts'), rows.length + ' of ' + rows.length + ' protocols');
  assert.equal(await evaluate('document.querySelectorAll("tbody tr").length'), 15);

  if (capture) await screenshot('1-board.png');
  const crosschecks = [];
  for (const row of rows.slice(0, 3)) {
    const line = await content('[data-row="' + row.slug + '"]');
    assert.ok(line.includes(smallUsd.format(row.implied_value_usd)));
    crosschecks.push({ slug: row.slug, rank: row.rank, exactUsd: row.implied_value_usd,
      coverValue: smallUsd.format(row.implied_value_usd), tvlUsd: row.tvl_usd, coverTvl: smallUsd.format(row.tvl_usd) });
  }
  const detail = rows[0];
  await route('detail/' + detail.slug, '.plan');
  assert.equal(await content('h1'), detail.name);
  assert.ok((await content('.stats')).includes(usd.format(detail.implied_value_usd)));
  assert.match(await content('main'), /independent nearby sector families/);
  const decisionPanel = '.stats + section';
  assert.match(await content(decisionPanel), /Zero reward costs .*break-even allocation/);
  assert.ok(await evaluate(element(decisionPanel) + '.getBoundingClientRect().bottom < innerHeight'));
  assert.equal(await evaluate('document.querySelectorAll(".plan li").length'), detail.farm_steps.length);
  await hit('details summary');
  assert.match(await content('details'), /Evidence trail/);
  assert.match(await content('details'), /Campaign|campaign/);
  const sourceRecord = JSON.parse(await content('details pre'));
  assert.equal(sourceRecord.slug, detail.slug);
  assert.equal(sourceRecord.tvl_usd, detail.tvl_usd);
  await hit('details summary');
  if (capture) await screenshot('2-detail.png');

  await route('board', '#q');
  await evaluate('window.scrollTo(0,0)');
  await hit('[data-filter=below]');
  await change('[data-filter=maxSpan]', '40');
  await change('[data-filter=maxCost]', '10');
  assert.match(await content('#results'), /Rank band width ≤ 40/);
  assert.ok(await evaluate('document.querySelectorAll("tbody tr").length') > 0);
  if (capture) await screenshot('3-filtered.png');
  const filtered = await content('#counts');

  await hit('[data-action=reset]');
  await change('#q', 'no-match-98125');
  assert.match(await content('#results'), /No protocols match/);
  await hit('[data-action=reset]');
  await change('[data-filter=category]', detail.category);
  assert.ok((await content('tbody')).includes(detail.name));
  await hit('[data-action=reset]');
  await hit('[data-filter=watch]');
  assert.match(await content('#counts'), /^40 of/);
  await hit('[data-filter=watch]');
  await hit('[data-sort=name]');
  assert.equal(await evaluate(element('[data-sort=name]') + '.closest("th").getAttribute("aria-sort")'), 'ascending');
  await hit('[data-action=reset]');
  await evaluate(element('[data-save]') + '.focus()');
  for (const type of ['keyDown', 'keyUp']) await call('Input.dispatchKeyEvent', { type, key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: type === 'keyDown' ? ' ' : undefined });
  assert.equal(await evaluate(element('[data-save]') + '.getAttribute("aria-pressed")'), 'true');
  await hit('[data-filter=saved]');
  assert.match(await content('#counts'), /^1 of/);
  await hit('[data-save]');
  assert.match(await content('#results'), /No protocols match/);
  await hit('[data-filter=saved]');
  await hit('[data-compare="' + rows[0].slug + '"]');
  await hit('[data-compare="' + rows[1].slug + '"]');
  await route('compare', '.detail-grid');
  assert.match(await content('main'), /No reversal|order reverses/);
  assert.match(await content('#pair-results'), /Insufficient assumptions/);
  await change('[data-pair=allocation]', '0');
  await change('[data-pair=share]', '50');
  assert.ok((await content('#pair-results')).includes(usd.format(-rows[0].plan.reviewMinutes / 60 * 20)));
  await change('[data-pair=allocation]', '10');
  await change('[data-pair=share]', '1');
  assert.ok((await content('#pair-results')).includes(usd.format(rows[0].implied_value_usd * .1 * .01)));
  await hit('[data-action=pair-reset]');
  assert.match(await content('#pair-results'), /Insufficient assumptions/);
  await route('audit', '#audit-q');
  await change('#audit-q', 'wbtc');
  assert.match(await content('#audit-results'), /Wrapped asset/);
  await route('method', 'table');
  assert.match(await content('main'), /Placebo: tracking age/);

  await route('detail/' + detail.slug, '#scenario-results');
  assert.match(await content('#scenario-results'), /Insufficient assumptions/);
  await change('[data-input=minutes]', '0');
  await change('[data-input=entry]', '1234');
  await change('[data-input=allocation]', '0');
  await change('[data-input=share]', '50');
  assert.match(await content('#scenario-results'), /\$1,234.*-\$1,234/);
  assert.equal(await evaluate('Array.from(document.querySelectorAll("dd")).at(-1).textContent'), '—');
  await hit('[data-action=scenario-reset]');
  assert.match(await content('#scenario-results'), /Insufficient assumptions/);
  await change('[data-input=allocation]', '10');
  await change('[data-input=share]', '.01');
  assert.match(await content('#scenario-results'), /Valuation sensitivity/);
  await route('board', '#q');
  await change('#board-order', 'scenario');
  assert.equal(await evaluate(element('tbody tr') + '.dataset.row'), detail.slug);
  assert.equal(await content('tbody tr:first-child td:first-child'), '1');
  await hit('[data-action=reset]');

  const download = join(session, 'downloads');
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: download });
  await hit('[data-action=csv]');
  const csv = join(download, 'token-launch-radar.csv');
  for (let i = 0; !existsSync(csv) && i < 100; i++) await delay(30);
  assert.equal(readFileSync(csv, 'utf8').split('\r\n').length, rows.length + 1);

  await viewport(390, 844, true);
  assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'));
  await route('detail/' + detail.slug, '.plan');
  assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'));
  await viewport(1440, 900);
  const identity = rows.map(r => [r.slug, r.name]);
  const visited = await evaluate('(async () => {let total=0; for (const [slug,name] of ' + JSON.stringify(identity.slice().reverse()) +
    ') { const next="#detail/"+encodeURIComponent(slug); if(location.hash!==next){ const changed=new Promise(ok=>window.addEventListener("hashchange",ok,{once:true})); location.hash=next; await changed; }' +
    'if(document.querySelector("h1")?.textContent===name && document.querySelector(".plan li"))total++; } return total; })()');
  assert.equal(visited, rows.length);

  const wrong = join(session, 'tampered');
  mkdirSync(join(wrong, 'dashboard'), { recursive: true });
  const { cpSync } = await import('node:fs');
  cpSync(join(output, 'dashboard'), join(wrong, 'dashboard'), { recursive: true });
  cpSync(join(output, 'evidence.js'), join(wrong, 'evidence.js'));
  const source = readFileSync(join(output, 'data.js'), 'utf8');
  const parsed = JSON.parse(source.slice('globalThis.RADAR_INPUT = '.length).trim().slice(0, -1));
  parsed.expected.board[0][2]++;
  writeFileSync(join(wrong, 'data.js'), 'globalThis.RADAR_INPUT = ' + JSON.stringify(parsed) + ';\n');
  await open(pathToFileURL(join(wrong, 'dashboard/index.html')).href);
  await waitFor('document.querySelector("#verification")?.textContent==="Verification failed"');
  assert.match(await content('main'), new RegExp(detail.slug));
  // Projection-only numeric checks used to miss edited product material.
  parsed.expected.board[0][2]--;
  writeFileSync(join(wrong, 'data.js'), 'globalThis.RADAR_INPUT = ' + JSON.stringify(parsed) + ';\n');
  const productSource = readFileSync(join(output, 'evidence.js'), 'utf8');
  writeFileSync(join(wrong, 'evidence.js'), productSource + '\nglobalThis.RadarSources[' + JSON.stringify(detail.slug) + '].url += "changed";\n');
  await open(pathToFileURL(join(wrong, 'dashboard/index.html')).href + '?source-tamper');
  await waitFor('document.querySelector("#verification")?.textContent==="Verification failed"');
  assert.match(await content('main'), /Content|evidence/);
  assert.deepEqual(errors, []);
  assert.deepEqual(remote, []);
  console.log(JSON.stringify({ browser: 'Chrome DevTools Protocol', fileOffline: true, remote, errors, viewport: [1440, 900],
    mobile: [390, 844], visited, testedKeyboard: true, tamper: { slug: detail.slug, deltaUsd: 1, rejected: true },
    comparedSharedAssumptions: true, checkedEvidenceTrail: true, sourceTamperRejected: true, filtered, crosschecks }, null, 2));
} finally {
  outbound.end();
  browser.kill();
}
