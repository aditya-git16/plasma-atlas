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

async function run(name, { hash = '', args = gpu, ...context }, use) {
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

const visit = (...job) => job;
const jobs = [
  visit('whole map, line modes, 2D', {}, async (page, shot) => {
    assert.equal(await page.locator('.labels button').count(), 21);
    await shot('map');
    await page.selectOption('[data-lens]', 'frequency');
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
    for (const start of ['[data-id=tokamak]', '.bar label']) {
      const b = await page.locator(start).first().boundingBox();
      await page.mouse.move(b.x + 8, b.y + 8);
      await page.mouse.down();
      await page.mouse.move(700, 500, { steps: 8 });
      assert.equal(await page.evaluate(() => getSelection().toString()), '', start);
      await page.mouse.up();
    }
  }),
  visit('wave', { hash: '#wave=6' }, async (page, shot) => {
    const fate = (id) => page.locator(`[data-id=${id}] [data-fate]`).getAttribute('title');
    assert.equal(await fate('ionosphere'), 'reflects', 'AM radio bounces off the ionosphere');
    await shot('wave');
    await page.getByRole('button', { name: 'FM radio' }).click();
    assert.equal(await fate('ionosphere'), 'passes', 'FM radio goes through it');
    assert.match(await page.locator('[data-wave-out]').textContent(), /100 MHz/);
    await page.click('[data-mode=wave]');
    assert.equal(await fate('ionosphere'), '', 'switched off again');
  }),
  visit('wave on a phone', { hash: '#wave=9.38', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, async (page, shot) => {
    assert.deepEqual(await hiddenNames(page), [], 'every plasma is named');
    const under = await page.evaluate(() => {
      const c = document.querySelector('.ticks .cutoff').getBoundingClientRect();
      const hits = [...document.querySelectorAll('.labels button')].filter((e) => {
        const b = e.getBoundingClientRect();
        return b.left < c.right && b.right > c.left && b.top < c.bottom && b.bottom > c.top;
      });
      return c.width > 0 ? hits.map((e) => e.dataset.id) : ['no cutoff label'];
    });
    assert.deepEqual(under, [], 'the cutoff covers no name');
    await shot('wave-phone');
  }),
  visit('pinching zooms the map, never the page', { hash: '#wave=6' }, async (page) => {
    const cdp = await page.context().newCDPSession(page);
    const spots = { name: '[data-id=icp]', tray: '[data-wave-tally]', menu: '.bar' };
    for (const [what, where] of Object.entries(spots)) {
      const b = await page.locator(where).boundingBox(), x = b.x + 20, y = b.y + 8;
      const width = () => page.evaluate(() => ['tokamak', 'dbd'].map((id) => document.querySelector(`[data-id=${id}]`).style.transform).join());
      const before = await width();
      await cdp.send('Input.synthesizePinchGesture', { x, y, scaleFactor: 1.2, relativeSpeed: 800, gestureSourceType: 'mouse' });
      await page.waitForTimeout(500);
      assert.equal(await page.evaluate(() => visualViewport.scale), 1, `the page stays put (${what})`);
      assert.notEqual(await width(), before, `the map zooms (${what})`);
    }
    await page.click('[data-height]', { trial: true });
  }),
  visit('a drag that begins on a name turns the map', { hash: '#wave=6' }, async (page) => {
    const spot = () => page.locator('[data-id=corona]').boundingBox();
    const b = await page.locator('[data-id=icp]').boundingBox(), from = await spot();
    await page.mouse.move(b.x + 20, b.y + 8);
    await page.mouse.down();
    await page.mouse.move(b.x + 200, b.y + 20, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    const to = await spot();
    assert.ok(Math.hypot(from.x - to.x, from.y - to.y) > 30, 'it turned');
    assert.ok(await page.locator('[data-panel]').isHidden(), 'and opened nothing');
    await page.locator('[data-id=corona]').click();
    assert.equal(await title(page), 'Solar corona', 'a still press opens it');
  }),
  visit('height and filter', {}, async (page, shot) => {
    await page.selectOption('[data-height]', 'field');
    await page.selectOption('[data-show]', 'fusion');
    await page.waitForTimeout(1800);
    assert.equal((await hiddenNames(page)).length, 18, 'only the fusion plasmas are named');
    await shot('fusion');
    assert.match(page.url(), /height=field&show=fusion/);
  }),
  visit('why a wave does what it does', { hash: '#ionosphere&wave=6' }, async (page, shot) => {
    const why = page.locator('[data-why-text]');
    assert.match(await why.textContent(), /mostly bounces back.*Can the electrons keep up\? Yes/s);
    await shot('why');
    await page.locator('#wave').fill('8');
    assert.match(await why.textContent(), /mostly passes.*Can the electrons keep up\? No/s, 'the reasons follow the slider');
    const bars = page.locator('[data-art=sweep]');
    await bars.scrollIntoViewIfNeeded();
    const b = await bars.boundingBox();
    await page.mouse.click(b.x + 4, b.y + b.height / 2);
    assert.match(await why.textContent(), /mostly bounces back/, 'a click on the bars picks another wave');
    await page.click('[data-close]');
    await page.click('[data-theory]');
    assert.equal(await title(page), 'How a plasma treats a wave');
    assert.equal(await page.locator('[data-panel] canvas').count(), 5);
    await page.waitForTimeout(1500);
    await shot('theory');
    await page.locator('[data-id=neon]').click();
    assert.match(await why.textContent(), /mostly passes/);
  }),
  visit('the basics', {}, async (page, shot) => {
    await page.click('[data-basics]');
    await page.waitForTimeout(1500);
    assert.ok(await page.locator('#basics h2').evaluate((e) => Math.abs(e.getBoundingClientRect().top) < 120), 'the link scrolls there');
    const drawn = () => page.locator('[data-basic]').evaluateAll((all) => all.filter((c) => c.getBoundingClientRect().top < innerHeight).map((c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.reduce((a, v, i) => (a + v * (i % 9973)) % 1e9, 0)));
    const one = await drawn();
    await page.waitForTimeout(400);
    const two = await drawn();
    assert.ok(one.length >= 3 && one.every((v, i) => v > 0 && v !== two[i]), 'the drawings are drawn, and move');
    await shot('basics');
    await page.click('[data-start-tour]');
    await page.waitForTimeout(1500);
    assert.equal(await title(page), 'A gas that has come apart');
    assert.equal(await page.evaluate(() => scrollY), 0, 'the tour starts at the map');
  }),
  visit('old links to paths open the plain map', { hash: '#path=tokamak' }, async (page) => {
    assert.ok(await page.locator('[data-panel]').isHidden());
    assert.equal((await hiddenNames(page)).length, 0);
    assert.equal(await page.locator('[data-mode=path]').count(), 0);
  }),
  visit('a whole tour', { hash: '#tour=radio.1' }, async (page, shot) => {
    for (let i = 1; i < 8; i++) await page.keyboard.press('ArrowRight');
    assert.match(await page.locator('[data-tour-count]').textContent(), /8 of 8/);
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(1700);
    await shot('tour');
    assert.ok(await page.locator('[data-panel] canvas').evaluate((c) => {
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      return d.some((v, i) => i % 4 === 3 && v > 0);
    }), 'the drawing is drawn');
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('[data-panel]').isHidden());
    await page.waitForTimeout(1800);
    assert.deepEqual(await hiddenNames(page), [], 'the whole map is back');
  }),
  visit('a link reopens the same view', { permissions: ['clipboard-read', 'clipboard-write'] }, async (page) => {
    await page.mouse.move(700, 450);
    await page.mouse.down();
    await page.mouse.move(860, 420, { steps: 8 });
    await page.mouse.up();
    await page.selectOption('[data-height]', 'pressure');
    await page.waitForTimeout(1600);
    await page.mouse.move(700, 450);
    await page.mouse.down();
    await page.mouse.move(790, 430, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(1900);
    await page.click('[data-link]');
    const link = await page.evaluate(() => navigator.clipboard.readText());
    const spot = () => page.locator('[data-id=tokamak]').boundingBox();
    const before = await spot();
    await page.goto('about:blank');
    await page.goto(link);
    await page.waitForTimeout(3200);
    const after = await spot();
    assert.ok(Math.hypot(before.x - after.x, before.y - after.y) < 25, `the tokamak is where it was (${JSON.stringify([before, after])})`);
    assert.equal(await page.locator('[data-height]').inputValue(), 'pressure');
  }),
  visit('figure', { acceptDownloads: true }, async (page, shot) => {
    await page.click('[data-figure]');
    await page.click('[data-add]');
    await page.locator('[data-k=name]').fill('Our <reactor>');
    await page.locator('[data-k=n1]').fill('3e17');
    assert.ok(await page.locator('[data-preview] text', { hasText: 'Our <reactor>' }).count());
    await shot('figure');
    for (const kind of ['svg', 'png']) {
      const [file] = await Promise.all([page.waitForEvent('download'), page.click(`[data-save=${kind}]`)]);
      assert.equal(file.suggestedFilename(), `plasma-map.${kind}`);
      if (folder) await file.saveAs(path.join(folder, `plasma-map.${kind}`));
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
    assert.equal(await page.locator('tbody tr').count(), 21);
  }),
  visit('page without JavaScript', { javaScriptEnabled: false }, async (page, shot) => {
    assert.equal(await page.locator('tbody tr').count(), 21);
    assert.equal(await page.locator('.formula math').count(), 6);
    await page.locator('.notes').scrollIntoViewIfNeeded();
    if (folder) await page.screenshot({ path: path.join(folder, 'notes.png'), fullPage: true });
  }),
];
// eight at a time: enough to be quick, few enough that each still runs smoothly
const results = [];
await Promise.all(
  Array.from({ length: 8 }, async () => {
    for (let j; (j = jobs.shift()); ) results.push(...(await Promise.allSettled([run(...j)])));
  }),
);
await server.close();
const failed = results.filter((r) => r.status === 'rejected');
for (const f of failed) console.error('FAILED', f.reason.message);
process.exit(failed.length ? 1 : 0);
