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

/** Where the tweens on the sheet start from, and go to, as a share of its height (100 is out of sight below). */
const sheetMoves = () =>
  window.__qirsh.gsap
    .getTweensOf(document.querySelector('#sheet'))
    .map((t) => [t.vars.startAt ? t.vars.startAt.yPercent : null, t.vars.yPercent]);

test('a sheet slides all the way up from the bottom as it opens, the page behind dimming with it', async ({
  page,
}) => {
  await openApp(page);
  // Tapped and checked in one go: the slide is over in a third of a second.
  const moves = await page.evaluate(
    (sheetMoves) => {
      document.querySelector('#fab').click();
      return [
        eval(sheetMoves)(),
        window.__qirsh.gsap.getTweensOf(document.querySelector('#scrim')).map((t) => t.vars.startAt.opacity),
      ];
    },
    '(' + sheetMoves + ')',
  );
  expect(moves).toEqual([[[100, 0]], [0]]);
  await expect(page.locator('#sheet')).toBeVisible();
});

test('closing slides it back down before it goes: it takes no taps meanwhile, and can come straight back', async ({
  page,
}) => {
  await openApp(page);
  await page.click('#fab');
  await expect(page.locator('#sheet')).toBeVisible();
  const closing = await page.evaluate(
    (sheetMoves) => {
      window.__qirsh.gsap.globalTimeline.timeScale(0.05); // slowed right down, to look at it on the way
      document.querySelector('#sheet [data-act=close]').click();
      const sheet = document.querySelector('#sheet');
      return {
        moves: eval(sheetMoves)(),
        shown: !sheet.hidden,
        inert: sheet.inert,
        scrimTaps: getComputedStyle(document.querySelector('#scrim')).pointerEvents,
      };
    },
    '(' + sheetMoves + ')',
  );
  expect(closing).toEqual({ moves: [[null, 100]], shown: true, inert: true, scrimTaps: 'none' });
  // Opened again on its way down: it comes back up and takes taps again.
  const back = await page.evaluate(
    (sheetMoves) => {
      document.querySelector('#fab').click();
      const sheet = document.querySelector('#sheet');
      return { moves: eval(sheetMoves)(), inert: sheet.inert };
    },
    '(' + sheetMoves + ')',
  );
  expect(back).toEqual({ moves: [[100, 0]], inert: false });
  await page.evaluate(() => {
    window.__qirsh.gsap.globalTimeline.timeScale(1); // returns the timeline: not sent back to the test
  });
  await expect(page.locator('#sheet')).toBeVisible();
  // Closed for real, it's gone once it has slid away.
  await page.click('#sheet [data-act=close]');
  await expect(page.locator('#sheet')).toBeHidden();
  await expect(page.locator('#scrim')).toBeHidden();
});

test('with reduced motion a sheet opens and closes at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page);
  const states = await page.evaluate(() => {
    const sheet = document.querySelector('#sheet');
    document.querySelector('#fab').click();
    const open = !sheet.hidden;
    document.querySelector('#sheet [data-act=close]').click();
    return [open, sheet.hidden, document.querySelector('#scrim').hidden];
  });
  expect(states).toEqual([true, true, true]);
});
