/* A calm first session: empty Home, simple new expenses, and a thinner History filter. */
import { test, expect, openApp, appState, openEntryMore, setHistFilter, pickCat } from './helpers.js';

test('after Start fresh, Home shows the balance and a nudge, not empty sections', async ({ page }) => {
  await openApp(page);
  await page.click('[data-act=clearSample]');
  await expect(page.locator('.home-start')).toContainText('Tap + to add your first expense');
  await expect(page.locator('.home-start')).toContainText('Everything stays on this phone');
  await expect(page.locator('#v-home [data-act=fold]')).toHaveCount(0);
  await expect(page.locator('#v-home h2', { hasText: 'Quick add' })).toHaveCount(0);

  // One entry brings the usual sections back.
  await page.click('#fab');
  await page.fill('#f-pay0', '3');
  await pickCat(page, 'coffee');
  await page.click('[data-act=fsave]');
  await expect(page.locator('.home-start')).toHaveCount(0);
  await expect(page.locator('#v-home [data-act=fold][data-v=quick]')).toHaveCount(1);
  await expect(page.locator('#v-home [data-act=fold][data-v=month]')).toHaveCount(1);
  await expect(page.locator('#v-home [data-act=fold][data-v=budgets]')).toHaveCount(1);
});

test('a new expense shows change up front; paybacks sit under More options', async ({ page }) => {
  await openApp(page);
  await page.click('[data-act=clearSample]');
  await page.click('#fab');
  await expect(page.locator('[data-act=ladd][data-k=back]')).toHaveCount(1);
  await expect(page.locator('[data-act=ladd][data-k=pay]')).toHaveCount(1);
  await expect(page.locator('[data-act=fadv]')).toHaveCount(0);
  await expect(page.locator('#f-date-hint')).toHaveText(/\d+ \w{3} \d{4}/);
  await openEntryMore(page);
  await expect(page.locator('[data-act=fadv]')).toHaveCount(1);
  await expect(page.locator('[data-act=fmore][data-v="0"]')).toHaveCount(1);
});

test('categories show the recent few first; the rest open under the + chip', async ({ page }) => {
  await openApp(page);
  await page.click('[data-act=clearSample]');
  await page.click('#fab');
  // Nothing used yet: the first three defaults (Food, Coffee, Groceries), then +.
  await expect(page.locator('#sheet [data-act=fcat]')).toHaveCount(3);
  await expect(page.locator('#sheet [data-act=fcats]')).toHaveText('+');
  await expect(page.locator('#sheet [data-act=fcat][data-v=food]')).toBeVisible();
  await expect(page.locator('#sheet [data-act=fcat][data-v=transport]')).toHaveCount(0);
  await page.click('#sheet [data-act=fcats][data-v="1"]');
  await expect(page.locator('#sheet [data-act=fcats]')).toHaveText('−');
  await expect(page.locator('#sheet [data-act=fcat][data-v=transport]')).toBeVisible();
  const orderBefore = await page
    .locator('#sheet [data-act=fcat]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-v')));
  await page.locator('#sheet').evaluate((el) => {
    el.scrollTop = Math.min(120, el.scrollHeight);
  });
  const scrollBefore = await page.locator('#sheet').evaluate((el) => el.scrollTop);
  await page.fill('#f-pay0', '4');
  await pickCat(page, 'transport');
  // Picking must not reorder chips or scroll the sheet back to the top.
  const orderAfter = await page
    .locator('#sheet [data-act=fcat]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-v')));
  expect(orderAfter).toEqual(orderBefore);
  await expect(page.locator('#sheet [data-act=fcat][data-v=transport]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(await page.locator('#sheet').evaluate((el) => el.scrollTop)).toBe(scrollBefore);
  await page.click('#sheet [data-act=fcats][data-v="0"]');
  await expect(page.locator('#sheet [data-act=fcat]')).toHaveCount(3);
  await expect(page.locator('#sheet [data-act=fcat][data-v=transport]')).toHaveCount(0);
  await page.click('[data-act=fsave]');
  // Next expense: Transport is among the recent three.
  await page.click('#fab');
  await expect(page.locator('#sheet [data-act=fcat][data-v=transport]')).toBeVisible();
  await expect(page.locator('#sheet [data-act=fcat]')).toHaveCount(3);
});

test('History keeps All / Out / In / Moves behind the filter chip', async ({ page }) => {
  await openApp(page);
  await page.click('.tabs [data-act=nav][data-v=history]');
  await expect(page.locator('[data-act=hfilterToggle]')).toHaveText(/All/);
  await expect(page.locator('#hfilters')).toBeHidden();
  await page.click('[data-act=hfilterToggle]');
  await expect(page.locator('#hfilters')).toBeVisible();
  await page.click('[data-act=hfilter][data-v=expense]');
  await expect(page.locator('[data-act=hfilterToggle]')).toHaveText(/Out/);
  await expect(page.locator('#hfilters')).toBeHidden();
  await expect(page.locator('[data-act=hfilter][data-v=expense]')).toHaveAttribute('aria-pressed', 'true');
  // Helper can open it again to switch.
  await setHistFilter(page, 'all');
  await expect(page.locator('[data-act=hfilterToggle]')).toHaveText(/All/);
});

test('Settings Backup says the data stays on the phone', async ({ page }) => {
  await openApp(page);
  await page.click('.tabs [data-act=nav][data-v=settings]');
  await expect(page.locator('#backupSec')).toContainText('Everything stays on this phone');
  expect((await appState(page)).sample).toBe(true);
});
