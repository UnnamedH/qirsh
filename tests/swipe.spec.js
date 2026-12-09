/* Swiping between tabs and pulling sheets down to close them, with real touch input. */
import { test, expect, openApp } from './helpers.js';

/** Drags a finger from one point to another in small steps, as a person would. With `hold`, the
    finger stays down and a function to lift it is returned. */
async function drag(page, from, to, { steps = 8, ms = 120, hold = false } = {}) {
  const cdp = await page.context().newCDPSession(page);
  const point = (x, y) => [{ x: Math.round(x), y: Math.round(y), id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(from.x, from.y) });
  for (let i = 1; i <= steps; i++) {
    const x = from.x + ((to.x - from.x) * i) / steps,
      y = from.y + ((to.y - from.y) * i) / steps;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(x, y) });
    await page.waitForTimeout(ms / steps);
  }
  const lift = async () => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  };
  if (hold) return lift;
  await lift();
}

const swipe = (page, dx, y = 400, x = 206) => drag(page, { x, y }, { x: x + dx, y });
/** Waits for the tab a swipe settles on (pages finish sliding just after the finger lifts). */
const onTab = (page, v) => expect(page.locator('.tabs [aria-current=page]')).toHaveAttribute('data-v', v);
const settled = (page) => page.waitForTimeout(300);

test('swiping sideways moves between tabs in the tab bar’s order', async ({ page }) => {
  await openApp(page);
  await swipe(page, -160);
  await onTab(page, 'history');
  await expect(page.locator('#v-history')).toBeVisible();
  await swipe(page, -160);
  await onTab(page, 'budgets');
  await swipe(page, -160);
  await onTab(page, 'settings');
  // There is nothing after Settings, so it stays.
  await swipe(page, -160);
  await settled(page);
  await onTab(page, 'settings');
  await swipe(page, 160);
  await onTab(page, 'budgets');
});

test('the next tab follows the finger: halfway shows half of each', async ({ page }) => {
  await openApp(page);
  const home = page.locator('#v-home'),
    history = page.locator('#v-history');
  const x = async (l) => Math.round((await l.boundingBox()).x);
  const start = await x(home);

  let lift = await drag(page, { x: 300, y: 400 }, { x: 94, y: 400 }, { hold: true }); // 206px: half the screen
  await expect(history).toBeVisible();
  expect(await x(home)).toBe(start - 206);
  expect(await x(history)).toBe(start - 206 + 412);
  await lift();
  await onTab(page, 'history');
  await settled(page);
  await page.click('.tabs [data-act=nav][data-v=home]');

  lift = await drag(page, { x: 300, y: 400 }, { x: 100, y: 400 }, { hold: true, ms: 400 });
  await lift();
  await onTab(page, 'history');
  await expect(home).toBeHidden();
  expect(await x(history)).toBe(start);

  // A short, slow swipe slides both pages back.
  lift = await drag(page, { x: 300, y: 400 }, { x: 220, y: 400 }, { hold: true, ms: 600 });
  await expect(page.locator('#v-budgets')).toBeVisible();
  await lift();
  await settled(page);
  await onTab(page, 'history');
  await expect(page.locator('#v-budgets')).toBeHidden();
  expect(await x(history)).toBe(start);
});

test('small, vertical and edge swipes don’t change tab', async ({ page }) => {
  await openApp(page);
  await swipe(page, -40); // too short
  await drag(page, { x: 206, y: 500 }, { x: 150, y: 300 }); // mostly a scroll
  await expect.poll(() => page.evaluate(() => scrollY), 'the page still scrolls').toBeGreaterThan(0);
  await drag(page, { x: 8, y: 400 }, { x: 200, y: 400 }); // from the edge: the phone's Back gesture
  await drag(page, { x: 404, y: 400 }, { x: 200, y: 400 });
  await settled(page);
  await onTab(page, 'home');
});

test('swiping from an account’s page leaves it for the next tab', async ({ page }) => {
  await openApp(page);
  await page.click('.acc[data-id=whish]');
  await expect(page.locator('#v-history .acct-head')).toBeVisible();
  // Lower than the usual y: the account header pushes Search down into the middle of the screen,
  // and a swipe that starts on the search field is left to the field (moving the caret).
  await swipe(page, 160, 520);
  await onTab(page, 'home');
  await page.click('.tabs [data-act=nav][data-v=history]');
  await expect(page.locator('#v-history .acct-head')).toHaveCount(0);
});

test('pulling a sheet down closes it; a short pull springs back', async ({ page }) => {
  await openApp(page);
  await page.click('#fab');
  const sheet = page.locator('#sheet');
  const top = () => sheet.evaluate((el) => Math.round(el.getBoundingClientRect().top));
  await expect(sheet).toBeVisible();
  await page.waitForTimeout(300); // the opening animation
  const box = await sheet.boundingBox();
  const grab = { x: box.x + box.width / 2, y: box.y + 12 };

  await drag(page, grab, { x: grab.x, y: grab.y + 30 }, { ms: 400 });
  await expect(sheet).toBeVisible();
  await expect.poll(() => sheet.evaluate((el) => el.style.transform)).toBe('');
  await expect.poll(top).toBe(Math.round(box.y));

  await drag(page, grab, { x: grab.x, y: grab.y + 260 });
  await expect(sheet).toBeHidden();
  await expect(page.locator('#scrim')).toBeHidden();

  // It opens normally again afterwards, in place.
  await page.click('#fab');
  await expect(sheet).toBeVisible();
  await expect.poll(top).toBe(Math.round(box.y));
});

test('sideways swipes inside a sheet don’t change tab', async ({ page }) => {
  await openApp(page);
  await page.click('#fab');
  await swipe(page, -160, 600);
  await settled(page);
  await expect(page.locator('#sheet')).toBeVisible();
  await onTab(page, 'home');
});

test('a sheet scrolled down scrolls back up first instead of closing', async ({ page }) => {
  await openApp(page);
  await page.click('.tabs [data-act=nav][data-v=settings]');
  await page.click('[data-act=showNews]'); // "What's new": long enough to scroll
  const sheet = page.locator('#sheet');
  await page.waitForTimeout(300);
  await sheet.evaluate((el) => (el.scrollTop = 200));
  const box = await sheet.boundingBox();
  const mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await drag(page, mid, { x: mid.x, y: mid.y + 150 });
  await expect(sheet).toBeVisible();
  expect(await sheet.evaluate((el) => el.scrollTop)).toBeLessThan(200);
});

test('with reduced motion nothing slides or fades, on any element', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page);
  await page.click('#fab');
  await expect(page.locator('#sheet')).toBeVisible();
  const moving = await page.evaluate(() =>
    [...document.querySelectorAll('*')]
      .filter((el) => {
        const s = getComputedStyle(el);
        return s.animationName !== 'none' || s.transitionDuration.split(',').some((d) => parseFloat(d) > 0);
      })
      .map((el) => el.tagName + '.' + el.className),
  );
  expect(moving).toEqual([]);
});

/** Taps `tap`, then says where the slides on the elements matching each of `sels` start from (+28 comes
    from the right), all in one go: a slide is over in a fifth of a second. */
const tapSlides = (page, tap, ...sels) =>
  page.evaluate(
    ([tap, sels]) => {
      document.querySelector(tap).click();
      return sels.map((sel) =>
        [...document.querySelectorAll(sel)].flatMap(
          (el) =>
            window.__qirsh.gsap
              .getTweensOf(el)
              .map((t) => t.vars.startAt && t.vars.startAt.x)
              .filter((x) => x !== undefined), // a press's fade doesn't move anything
        ),
      );
    },
    [tap, sels],
  );

const tab = (v) => '.tabs [data-act=nav][data-v=' + v + ']';
const prev = '#v-history [data-act=month][data-v="-1"]',
  next = '#v-history [data-act=month][data-v="1"]';

test('tapping a tab slides it in from the side it sits on in the tab bar', async ({ page }) => {
  await openApp(page);
  expect(await tapSlides(page, tab('budgets'), '#v-budgets')).toEqual([[28]]);
  expect(await tapSlides(page, tab('history'), '#v-history')).toEqual([[-28]]);
  // The tab already open doesn't move.
  await settled(page);
  expect(await tapSlides(page, tab('history'), '#v-history')).toEqual([[]]);
});

test('stepping through months and weeks slides the date and the list, not the controls', async ({ page }) => {
  await openApp(page);
  await page.click(tab('history'));
  await settled(page);
  expect(
    await tapSlides(
      page,
      prev,
      '.month-switch strong',
      '#histList',
      '.stats',
      '#v-history .filters, #v-history .seg.wide, #v-history .month-switch',
    ),
  ).toEqual([[-28], [-28], [-28], []]);
  await page.click('#v-history [data-act=hperiod][data-v=week]');
  expect(await tapSlides(page, next, '#histList')).toEqual([[28]]);
});

test('with reduced motion, tabs and months change without sliding', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page);
  expect(await tapSlides(page, tab('history'), '#v-history')).toEqual([[]]);
  expect(await tapSlides(page, prev, '#v-history, #v-history *')).toEqual([[]]);
});
