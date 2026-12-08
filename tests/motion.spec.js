/* Motion and the small web-guideline details: shared timings, only transform and opacity animated, reduced motion
   honoured everywhere, taps that never wait, and a way past the header for a keyboard. */
import fs from 'node:fs';
import { test, expect, openApp, unlockPlus } from './helpers.js';

const css = fs.readFileSync('css/styles.css', 'utf8');

test('every transition and animation in the stylesheet moves only transform and opacity', () => {
  expect(css, 'transition: all').not.toMatch(/transition:\s*all\b/);
  // Properties named in a `transition:` (a list of "property duration easing" groups)...
  const allowed = new Set(['transform', 'opacity']);
  for (const m of css.matchAll(/transition:([^;]+);/g)) {
    const groups = m[1].split(',').map((g) => g.trim().split(/\s+/)[0]);
    for (const prop of groups) expect(allowed.has(prop), 'transition of ' + prop).toBe(true);
  }
  // ...and in the steps of each @keyframes.
  for (const m of css.matchAll(/@keyframes\s+[\w-]+\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)) {
    for (const d of m[1].matchAll(/([\w-]+)\s*:/g))
      expect(allowed.has(d[1]), 'keyframe sets ' + d[1]).toBe(true);
  }
});

test('the timings and easings are shared variables, and the animations use them', async ({ page }) => {
  await openApp(page);
  const t = await page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    return ['--dur-fast', '--dur', '--dur-slow', '--ease-out', '--ease-in'].map((n) =>
      cs.getPropertyValue(n).trim(),
    );
  });
  expect(t[0]).toBe('0.15s');
  expect(t[1]).toBe('0.2s');
  expect(t[2]).toBe('0.4s');
  expect(t[3]).toContain('cubic-bezier');
  expect(t[4]).toContain('cubic-bezier');
  await page.click('#fab');
  const sheet = await page.locator('#sheet').evaluate((e) => {
    const s = getComputedStyle(e);
    return [s.animationDuration, s.animationTimingFunction];
  });
  expect(sheet[0]).toBe('0.2s');
  expect(sheet[1]).toContain('cubic-bezier(0.215, 0.61, 0.355, 1)');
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
  await page.click('#fab');
  const sheet = await page
    .locator('#sheet')
    .evaluate((e) => parseFloat(getComputedStyle(e).animationDuration));
  expect(sheet).toBeLessThan(0.001);
  const scroll = await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior);
  expect(scroll).toBe('auto');
});

/* Slows every animation right down, so a test can see one while it runs. */
const slowMotion = (page, secs = 5) =>
  page.addStyleTag({ content: `:root { --dur: ${secs}s; --dur-fast: ${secs}s; }` });
/* The animations running on the page, as "what it's on" labels. */
const running = (page) =>
  page.evaluate(() =>
    document.getAnimations().map((a) => {
      const t = a.effect && a.effect.target;
      return t ? (t.id ? '#' + t.id : '') + '.' + String(t.getAttribute('class') || '').split(' ')[0] : '';
    }),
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
    () => document.getAnimations().filter((a) => a.effect.target.tagName === 'circle').length,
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
  // Nothing that takes any time: at most a CSS one cut to 0.01ms by the reduced-motion rule.
  const slow = await page.evaluate(
    () => document.getAnimations().filter((x) => x.effect.getComputedTiming().duration > 1).length,
  );
  expect(slow).toBe(0);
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
