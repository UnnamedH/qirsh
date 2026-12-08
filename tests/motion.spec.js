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

test('a picked slice grows by transform, not by getting thicker, and the rest fade', async ({ page }) => {
  await openApp(page);
  await unlockPlus(page);
  await page.click('.tabs [data-act=nav][data-v=history]');
  await page.click('[data-act=hmode][data-v=chart]');
  await page.locator('.pie-row').first().click();
  const sel = page.locator('.pie circle.sel');
  await expect(sel).toHaveCSS('transform', /^matrix\(1\.07, 0, 0, 1\.07/);
  await expect(sel).toHaveCSS('stroke-width', '6px'); // unchanged
  await expect(sel).toHaveCSS('transition-property', 'opacity, transform');
  await expect(page.locator('.pie circle:not(.sel)').first()).toHaveCSS('opacity', '0.28');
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
