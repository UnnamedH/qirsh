/* Every button shows it was pressed, even one that the page redraws straight away. */
import { test, expect, openApp } from './helpers.js';

/** The pressed look of `sel` while the mouse is held down on it: its opacity and horizontal scale. */
async function pressed(page, sel) {
  const box = await page.locator(sel).first().boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  const look = await page
    .locator(sel)
    .first()
    .evaluate((el) => {
      const s = getComputedStyle(el);
      return { opacity: +s.opacity, scale: s.transform === 'none' ? 1 : new DOMMatrix(s.transform).a };
    });
  await page.mouse.up();
  return look;
}

test('a pressed button dims at once; small ones shrink a touch, rows only dim', async ({ page }) => {
  await openApp(page);
  expect(await pressed(page, '#fab')).toEqual({ opacity: 0.6, scale: 0.95 });
  await page.click('#sheet [data-act=close]');
  expect(await pressed(page, '.tabs [data-v=budgets]')).toEqual({ opacity: 0.6, scale: 0.95 });
  await page.click('.tabs [data-v=home]');
  expect(await pressed(page, '[data-act=repeatEdit]')).toEqual({ opacity: 0.6, scale: 0.95 });
  await page.click('#sheet [data-act=close]');
  expect(await pressed(page, '[data-act=repeat]')).toEqual({ opacity: 0.6, scale: 1 });
});

test('Add again on a recent entry: the redrawn entry fades back from pressed', async ({ page }) => {
  await openApp(page);
  await page.click('[data-act=quickTab][data-v=recent]');
  // Tapped and checked in one go: the fade is over in a quarter of a second. It starts on the next frame.
  const fades = await page.evaluate(async () => {
    const btn = document.querySelector('[data-act=repeat]'),
      key = btn.dataset.key;
    btn.click();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return window.__qirsh.gsap
      .getTweensOf(document.querySelector('[data-act=repeat][data-key="' + CSS.escape(key) + '"]'))
      .map((t) => t.vars.startAt.autoAlpha);
  });
  expect(fades).toEqual([0.6]);
});

test('with reduced motion a press still dims, but nothing shrinks', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page);
  expect(await pressed(page, '#fab')).toEqual({ opacity: 0.6, scale: 1 });
});

test('a sheet rises as it opens', async ({ page }) => {
  await openApp(page);
  // Tapped and checked in one go: the rise is over in a fifth of a second.
  const rise = await page.evaluate(() => {
    document.querySelector('#fab').click();
    return window.__qirsh.gsap.getTweensOf(document.querySelector('#sheet')).map((t) => t.vars.startAt.y);
  });
  expect(rise).toEqual([24]);
  await expect(page.locator('#sheet')).toBeVisible();
});

test('a fold’s chevron turns as the section opens or closes', async ({ page }) => {
  await openApp(page);
  await page.click('[data-act=fold][data-v=quick]');
  const turn = await page.evaluate(() =>
    window.__qirsh.gsap
      .getTweensOf(document.querySelector('[data-act=fold][data-v=quick] > svg'))
      .map((t) => [t.vars.startAt.rotation, t.vars.rotation]),
  );
  expect(turn).toEqual([[90, 0]]);
});
