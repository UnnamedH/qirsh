/* Motion and the small web-guideline details: GSAP does the moving (js/ui/motion.js), only transform and opacity,
   reduced motion honoured everywhere, taps that never wait, and a way past the header for a keyboard. */
import fs from 'node:fs';
import { test, expect, openApp, unlockPlus } from './helpers.js';

const css = fs.readFileSync('css/styles.css', 'utf8');

/* The GSAP tweens running that move something (a press's fade back moves nothing, so it isn't one). */
const moving = (page) =>
  page.evaluate(() =>
    window.__qirsh.gsap.globalTimeline
      .getChildren(true, true, false)
      .filter((tw) =>
        ['x', 'y', 'scale', 'scaleX', 'rotation'].some(
          (k) => k in tw.vars || (tw.vars.startAt && k in tw.vars.startAt),
        ),
      )
      .map((tw) => String(tw.targets()[0] && tw.targets()[0].className)),
  );

test('every transition and animation in the stylesheet moves only transform and opacity', () => {
  expect(css, 'transition: all').not.toMatch(/transition:\s*all\b/);
  // Properties named in a `transition:` (a list of "property duration easing" groups)...
  const allowed = new Set(['transform', 'opacity']);
  for (const m of css.matchAll(/transition:([^;]+);/g)) {
    const groups = m[1].split(',').map((g) => g.trim().split(/\s+/)[0]);
    // `none` switches transitions off (the reduced-motion rule).
    for (const prop of groups)
      expect(allowed.has(prop) || prop === 'none', 'transition of ' + prop).toBe(true);
  }
  // ...and in the steps of each @keyframes.
  for (const m of css.matchAll(/@keyframes\s+[\w-]+\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)) {
    for (const d of m[1].matchAll(/([\w-]+)\s*:/g))
      expect(allowed.has(d[1]), 'keyframe sets ' + d[1]).toBe(true);
  }
});

test('the stylesheet has no animations of its own: GSAP does the moving, CSS only holds the states', () => {
  expect(css).not.toMatch(/@keyframes/);
  // Any animation property left only switches animation off (the reduced-motion rule).
  for (const m of css.matchAll(/(?:^|[\s;{])animation(?:-[\w-]+)?\s*:\s*([^;]+);/g))
    expect(m[1].trim(), 'animation: ' + m[1]).toMatch(/^none\b/);
});

test('with reduced motion on, nothing animates: sheets, chevrons and slices all finish at once', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page);
  await unlockPlus(page);
  await page.click('.tabs [data-act=nav][data-v=history]');
  await page.click('[data-act=hmode][data-v=chart]');
  await page.locator('.pie-row').first().click();
  const secs = await page.evaluate(() =>
    [...document.querySelectorAll('.pie circle')].map((c) =>
      parseFloat(getComputedStyle(c).transitionDuration),
    ),
  );
  for (const s of secs) expect(s).toBeLessThan(0.001);
  expect(await moving(page)).toEqual([]);
  await page.click('#fab');
  expect(await moving(page)).toEqual([]);
  const scroll = await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior);
  expect(scroll).toBe('auto');
});

/* Slows every GSAP animation right down (about `secs` seconds each), so a test can see one while it runs. */
const slowMotion = (page, secs = 5) =>
  page.evaluate((secs) => {
    window.__qirsh.gsap.globalTimeline.timeScale(0.2 / secs); // returns the timeline: not sent back to the test
  }, secs);
/* The GSAP animations running on the page, as "what it's on" labels. */
const running = (page) =>
  page.evaluate(() =>
    window.__qirsh.gsap.globalTimeline
      .getChildren(true, true, false)
      .flatMap((tw) => tw.targets())
      .filter((t) => t instanceof Element)
      .map((t) => (t.id ? '#' + t.id : '') + '.' + String(t.getAttribute('class') || '').split(' ')[0]),
  );

test('a picked slice grows by transform, not by getting thicker, and eases into it', async ({ page }) => {
  await openApp(page);
  await unlockPlus(page);
  await page.click('.tabs [data-act=nav][data-v=history]');
  await page.click('[data-act=hmode][data-v=chart]');
  await page.locator('.pie-row').first().click();
  const sel = page.locator('.pie circle.sel');
  await expect(sel).toHaveCSS('transform', /^matrix\(1\.07, 0, 0, 1\.07/);
  await expect(sel).toHaveCSS('stroke-width', '6px'); // unchanged
  await expect(page.locator('.pie circle:not(.sel)').first()).toHaveCSS('opacity', '0.28');
  // Picking another one animates the change: the chart is redrawn, so it's done by motion.js, not CSS.
  await slowMotion(page);
  await page.locator('.pie-row').nth(1).click();
  const anims = await page.evaluate(
    () =>
      window.__qirsh.gsap.globalTimeline
        .getChildren(true, true, false)
        .filter((tw) => tw.targets()[0] && tw.targets()[0].tagName === 'circle').length,
  );
  expect(anims).toBeGreaterThan(1);
});

test('a segmented control’s highlight slides to the new choice, then hands back to the button', async ({
  page,
}) => {
  await openApp(page);
  await page.click('.tabs [data-act=nav][data-v=history]');
  await slowMotion(page, 0.6);
  await page.click('[data-act=hmode][data-v=trends]');
  const seg = page.locator('.seg.wide');
  await expect(seg.locator('.seg-glide')).toHaveCount(1);
  await expect(seg.locator('[data-v=trends]')).toHaveClass(/gliding/);
  expect(await running(page)).toContain('.seg-glide');
  // Once it lands the stand-in is gone and the button wears its own highlight again.
  await expect(seg.locator('.seg-glide')).toHaveCount(0);
  await expect(seg.locator('[data-v=trends]')).not.toHaveClass(/gliding/);
  await expect(seg.locator('[data-v=trends]')).toHaveAttribute('aria-pressed', 'true');
});

test('a section that opens fades down into place, and one that closes fades out before it goes', async ({
  page,
}) => {
  await openApp(page);
  await slowMotion(page, 0.6);
  const body = page.locator('#fold-quick');
  await expect(body).toBeVisible();
  await page.click('[data-act=fold][data-v=quick]');
  // Still there while it fades out, and nothing saved yet.
  await expect(body).toHaveCount(1);
  expect(await running(page)).toContain('#fold-quick.fold-body');
  await expect(body).toHaveCount(0);
  expect(await page.evaluate(() => window.__qirsh.state.settings.homeFold.quick)).toBe(true);
  // Opening: it's back at once, fading in, and the chevron turns.
  await page.click('[data-act=fold][data-v=quick]');
  await expect(body).toHaveCount(1);
  const now = await running(page);
  expect(now).toContain('#fold-quick.fold-body');
  expect(
    now.some((x) => x === '.' || x.startsWith('.')),
    'the chevron turns too',
  ).toBe(true);
});

test('with reduced motion nothing slides or fades: choices and sections change at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page);
  await slowMotion(page);
  await page.click('[data-act=fold][data-v=quick]');
  await expect(page.locator('#fold-quick')).toHaveCount(0);
  await page.click('.tabs [data-act=nav][data-v=history]');
  await page.click('[data-act=hmode][data-v=trends]');
  await expect(page.locator('.seg-glide')).toHaveCount(0);
  // Nothing moves: at most a press fading back, which only changes opacity.
  expect(await moving(page)).toEqual([]);
});

test('every toggle that opens a panel names it, so it can fade in and out', async ({ page }) => {
  await openApp(page);
  await page.click('.tabs [data-act=nav][data-v=settings]');
  await page.click('[data-act=backupMode][data-v=out]');
  await expect(page.locator('[data-act=backupMode][data-v=out]')).toHaveAttribute(
    'aria-controls',
    'backupOut',
  );
  await expect(page.locator('#backupOut')).toBeVisible();
  await page.click('.tabs [data-act=nav][data-v=home]');
  for (const t of await page.locator('[aria-expanded][data-act]').all()) {
    const id = await t.getAttribute('aria-controls');
    expect(id, await t.getAttribute('data-act')).toBeTruthy();
    if ((await t.getAttribute('aria-expanded')) === 'true')
      await expect(page.locator('#' + id)).toHaveCount(1);
  }
});

test('everything with a tap handler, the ring included, never waits for a double tap', async ({ page }) => {
  await openApp(page);
  await unlockPlus(page);
  await page.click('.tabs [data-act=nav][data-v=history]');
  await page.click('[data-act=hmode][data-v=chart]');
  const kinds = await page.evaluate(() =>
    ['.pie svg', '.pie circle[data-act]', '[data-act=nav]'].map(
      (s) => getComputedStyle(document.querySelector(s)).touchAction,
    ),
  );
  for (const k of kinds) expect(k).toBe('manipulation');
});

test('a keyboard can skip the header: the first Tab reaches “Skip to content”, which moves focus to the page', async ({
  page,
}) => {
  await openApp(page);
  await page.keyboard.press('Tab');
  const skip = page.locator('a.skip');
  await expect(skip).toBeFocused();
  const box = await skip.boundingBox();
  expect(box.y).toBeGreaterThanOrEqual(0); // on screen once it has focus
  await page.keyboard.press('Enter');
  await expect(page.locator('main#main')).toBeFocused();
});
