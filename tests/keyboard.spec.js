import { test, expect, openApp } from './helpers.js';

test('switching USD / LL while typing keeps the cursor in the amount field', async ({ page }) => {
  await openApp(page);
  await page.click('#fab');
  await page.fill('#f-pay0', '12');
  await page.focus('#f-pay0');
  await page.click('[data-act=lcur][data-v=LBP]');
  expect(await page.evaluate(() => document.activeElement && document.activeElement.id)).toBe('f-pay0');
  await page.click('[data-act=lcur][data-v=USD]');
  expect(await page.evaluate(() => document.activeElement && document.activeElement.id)).toBe('f-pay0');
});
