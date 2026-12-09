import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.RADAR_PLAYWRIGHT ?? 'playwright');
const output = resolve(process.argv[2] ?? 'out');
const capture = process.argv.includes('--capture');
const root = pathToFileURL(resolve(output, 'dashboard/index.html')).href;
const { rows } = JSON.parse(readFileSync(resolve(output, 'board.json'), 'utf8'));
const detail = rows.find(r => r.slug === 'onre') ?? rows[0];
const browser = await chromium.launch({
  headless: true, executablePath: process.env.RADAR_CHROME,
  args: ['--disable-background-networking', '--disable-component-update', '--disable-sync', '--no-first-run']
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1,
  acceptDownloads: true, locale: 'en-US' });
const errors = [];
const remote = [];
context.on('request', request => { if (/^https?:/.test(request.url())) remote.push(request.url()); });
await context.route(/^https?:/, route => route.abort());
const page = await context.newPage();
page.on('pageerror', error => errors.push(error.message));
page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
try {
  await page.goto(root);
  await page.locator('tbody tr').first().waitFor();
  assert.equal(await page.locator('tbody tr').count(), 18);
  assert.match(await page.locator('#counts').textContent(), new RegExp(rows.length + ' of ' + rows.length));
  const target = p => p.replace(/[\W_]+/g, '');
  await page.locator('#q').fill('not-a-known-protocol-98125');
  assert.match(await page.locator('#results').textContent(), /No protocols match/);
  await page.locator('#q').fill(detail.slug);
  assert.ok((await page.locator('#results').textContent()).includes(detail.name));
  await page.locator('[data-action="reset"]').first().click();
  await page.locator('#cat').selectOption(detail.category);
  assert.ok(await page.locator('.chip').count());
  assert.ok((await page.locator('tbody tr td:nth-child(3)').allTextContents()).every(x => x === detail.category));
  await page.locator('[data-clear="cat"]').click();
  await page.locator('[data-action="watch"]').click();
  assert.match(await page.locator('#counts').textContent(), /^40 of/);
  await page.locator('[data-action="watch"]').click();
  await page.locator('[data-sort="name"]').click();
  assert.equal(await page.locator('[data-sort="name"]').getAttribute('aria-pressed'), 'true');
  await page.locator('[data-action="reset"]').first().click();
  await page.locator('[data-save]').first().click();
  await page.locator('[data-action="saved"]').click();
  assert.match(await page.locator('#counts').textContent(), /^1 of/);
  await page.locator('[data-save]').first().click();
  assert.match(await page.locator('#results').textContent(), /No protocols match/);
  await page.locator('[data-action="saved"]').click();
  await page.locator('[data-compare]').nth(1).check();
  await page.locator('[data-compare]').nth(2).check();
  await page.locator('[data-nav="compare"]').click();
  await page.locator('.compare-grid').waitFor();
  assert.equal(await page.locator('.compare-grid section').count(), 2);
  await page.locator('[data-nav="audit"]').click();
  await page.locator('#audit-q').fill('wbtc');
  assert.ok((await page.locator('#audit-results').textContent()).toLowerCase().includes('bridge'));
  await page.locator('[data-nav="method"]').click();
  await page.getByRole('heading',{name:'Held-out comparison'}).waitFor();
  assert.equal(await page.locator('table tbody tr').count(), 5);
  await page.goto(root + '#detail/' + encodeURIComponent(detail.slug));
  await page.getByRole('heading',{name:detail.name, exact:true}).waitFor();
  assert.equal(await page.locator('.plan li').count(), detail.farm_steps.length);
  await page.goto(root);
  await page.locator('#results').waitFor();
  const downloadPromise = page.waitForEvent('download');
  await page.locator('[data-action="csv"]').click();
  const csv = await downloadPromise;
  assert.equal(target(csv.suggestedFilename()), 'tokenlaunchradarcsv');
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await page.setViewportSize({ width: 1440, height: 900 });
  if (capture) {
    mkdirSync('screenshots', { recursive: true });
    const shot = await context.newPage();
    shot.on('pageerror', e => errors.push(e.message));
    shot.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    await shot.goto(root);
    await shot.locator('tbody tr').first().waitFor();
    await shot.screenshot({path:'screenshots/1-board.png', animations:'disabled'});
    await shot.goto(root + '#detail/' + encodeURIComponent(detail.slug));
    await shot.locator('.plan').waitFor();
    await shot.screenshot({path:'screenshots/2-detail.png', animations:'disabled'});
    await shot.goto(root + '#board');
    await shot.locator('#chain').selectOption('Ethereum');
    await shot.locator('#conf').selectOption('High');
    assert.match(await shot.locator('#chips').textContent(), /Ethereum.*High/);
    assert.ok(await shot.locator('tbody tr').count());
    await shot.screenshot({path:'screenshots/3-filtered.png', animations:'disabled'});
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(remote, []);
  console.log('Browser passed: offline file, filters, search, sort, saved list, compare, audit, method, detail, CSV, mobile width and no remote or console errors.');
} finally { await browser.close(); }
