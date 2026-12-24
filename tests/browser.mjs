// Opens the built map in Chrome and uses it. Run `npm run build` first, then `npm run smoke`.
// The checks run side by side, each in its own browser, and take a few seconds.
// `npm run smoke -- --shots <folder>` also saves pictures.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const at = process.argv.indexOf('--shots');
const folder = at > 0 ? path.resolve(process.argv[at + 1]) : null;
const server = await preview({ preview: { port: 4390, strictPort: false }, logLevel: 'error' });
const url = server.resolvedUrls.local[0];
const gpu = process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : [];

async function visit(name, { hash = '', args = gpu, ...context }, use) {
  const browser = await chromium.launch({ channel: 'chrome', args });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, ...context });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.goto(url + hash);
    await page.waitForTimeout(hash ? 2600 : 1500);
    await use(page, (n) => folder && page.screenshot({ path: path.join(folder, `${n}.png`) }));
    if (name !== 'no WebGL') assert.deepEqual(errors, [], `${name}: errors in the console`);
    console.log(`ok  ${name}`);
  } finally {
    await browser.close();
  }
}
const title = (page) => page.locator('[data-panel] h2').textContent();
const hiddenNames = (page) => page.evaluate(() => [...document.querySelectorAll('.labels button')].filter((e) => e.style.visibility !== 'visible').map((e) => e.dataset.id));
/** Names, ticks and buttons that the open side panel covers, or that the left edge cuts off. */
const covered = (page) =>
  page.evaluate(() => {
    const edge = document.querySelector('[data-panel]').getBoundingClientRect().left;
    return [...document.querySelectorAll('.labels button, .ticks span, .bar button')]
      .filter((e) => getComputedStyle(e).visibility === 'visible')
      .filter((e) => e.getBoundingClientRect().right > edge + 1 || e.getBoundingClientRect().left < -1)
      .map((e) => e.textContent);
  });

const checks = [
  visit('whole map, line modes, 2D', {}, async (page, shot) => {
    assert.equal(await page.locator('.labels button').count(), 15);
    await shot('map');
    await page.click('[data-lens=frequency]');
    assert.ok(await page.getByText('100 THz', { exact: false }).count());
    await page.click('[data-view="2d"]');
    await page.waitForTimeout(1900);
    await shot('flat');
  }),
  visit('compare two plasmas', { hash: '#appj' }, async (page, shot) => {
    assert.equal(await title(page), 'Cold plasma jet');
    await page.evaluate(() => (location.hash = 'tokamak'));
    await page.waitForTimeout(1900);
    assert.equal(await title(page), 'Tokamak core');
    assert.equal(await page.locator('.ratio').first().textContent(), '×62');
    await shot('tokamak');
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('[data-panel]').isHidden());
  }),
  visit('make your own', {}, async (page, shot) => {
    await page.mouse.click(330, 640);
    assert.equal(await title(page), 'Your own plasma');
    await page.locator('#own-n').fill('26');
    await page.locator('#own-T').fill('0');
    assert.match(await page.locator('[data-live] .nums dd').first().textContent(), /740 pm/);
    await page.waitForTimeout(1300);
    await shot('own');
  }),
  ...[[1440, 900], [900, 700], [820, 1100], [780, 900]].map(([width, height]) =>
    visit(`names and panel at ${width} px`, { viewport: { width, height } }, async (page, shot) => {
      assert.deepEqual(await hiddenNames(page), [], 'every plasma is named');
      await page.evaluate(() => (location.hash = 'icp'));
      await page.waitForTimeout(1700);
      await page.click('[data-act=tweak]');
      await page.waitForTimeout(1400);
      assert.deepEqual(await covered(page), [], 'nothing is behind the panel');
      assert.deepEqual(await hiddenNames(page), [], 'every plasma is named beside the panel');
      await shot(`panel-${width}`);
    }),
  ),
  visit('dragging from a name selects no text', {}, async (page) => {
    for (const start of ['[data-id=tokamak]', '.bar span']) {
      const b = await page.locator(start).first().boundingBox();
      await page.mouse.move(b.x + 8, b.y + 8);
      await page.mouse.down();
      await page.mouse.move(700, 500, { steps: 8 });
      assert.equal(await page.evaluate(() => getSelection().toString()), '', start);
      await page.mouse.up();
    }
  }),
  visit('scroll and keyboard', {}, async (page) => {
    await page.mouse.move(640, 420);
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(400);
    assert.ok((await page.evaluate(() => scrollY)) > 0, 'scrolling down moves the page');
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(400);
    await page.mouse.wheel(0, -300);
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => scrollY), 0, 'scrolling up zooms');
    await page.locator('[data-id=neon]').focus();
    await page.keyboard.press('Enter');
    assert.equal(await title(page), 'Neon sign');
  }),
  visit('phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, async (page, shot) => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scrolling');
    assert.deepEqual(await hiddenNames(page), [], 'every plasma is named');
    await shot('phone');
  }),
  visit('reduced motion', { hash: '#icp', reducedMotion: 'reduce' }, async (page) => {
    assert.equal(await title(page), 'Chip etcher');
  }),
  visit('no WebGL', { args: ['--disable-gpu', '--disable-3d-apis'] }, async (page) => {
    assert.ok(await page.locator('[data-fail]').isVisible());
    assert.equal(await page.locator('tbody tr').count(), 15);
  }),
  visit('page without JavaScript', { javaScriptEnabled: false }, async (page, shot) => {
    assert.equal(await page.locator('tbody tr').count(), 15);
    assert.equal(await page.locator('.formula math').count(), 4);
    await page.locator('.notes').scrollIntoViewIfNeeded();
    if (folder) await page.screenshot({ path: path.join(folder, 'notes.png'), fullPage: true });
  }),
];
const results = await Promise.allSettled(checks);
await server.close();
const failed = results.filter((r) => r.status === 'rejected');
for (const f of failed) console.error('FAILED', f.reason.message);
process.exit(failed.length ? 1 : 0);
