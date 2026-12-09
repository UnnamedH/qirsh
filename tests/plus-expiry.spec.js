/* Frata Plus codes that end: a code with an end day stops working after it, says so, and old codes are unaffected. */
import { test, expect, openApp, plusCode } from './helpers.js';

const typeCode = async (page, code) => {
  await page.click('.tabs [data-act=nav][data-v=settings]');
  await page.click('#plusSec [data-act=plusOpen]');
  await page.fill('#plus-code', code);
  await page.click('#sheet [data-act=plusUnlock]');
};

test('a typed code that has run out says when, and does not unlock', async ({ page }) => {
  await openApp(page);
  await typeCode(page, await plusCode('Rita', undefined, { e: '2020-01-31' }));
  await expect(page.locator('#plus-err')).toBeVisible();
  await expect(page.locator('#plus-err')).toHaveText('That code ran out on 31 Jan 2020. Ask for a new one.');
  await expect(page.locator('#sheet .plus-ok')).toHaveCount(0);
  expect(await page.evaluate(() => window.__qirsh.state.unlock)).toBeFalsy();
});

test('a code with an end day still ahead unlocks, and shows the day', async ({ page }) => {
  await openApp(page);
  await typeCode(page, await plusCode('Rita', undefined, { e: '2099-12-31' }));
  await expect(page.locator('#sheet .plus-ok')).toHaveText(
    'Unlocked for Rita, until 31 Dec 2099. Thank you for supporting Frata!',
  );
  await page.click('#sheet [data-act=close]');
  await expect(page.locator('#plusSec')).toContainText('until 31 Dec 2099');
});

test('a code with a broken end day is refused as not right', async ({ page }) => {
  await openApp(page);
  await typeCode(page, await plusCode('Rita', undefined, { e: 'soon' }));
  await expect(page.locator('#plus-err')).toHaveText('That code doesn’t work. Check it was copied in full.');
});

test('a saved code that has run out locks the paid views again, says why, and a new code replaces it', async ({
  page,
}) => {
  const old = await plusCode('Rita', undefined, { e: '2020-01-31' });
  await openApp(page, { storage: { 'qirsh.v1': JSON.stringify({ tx: [], unlock: { code: old } }) } });
  await page.click('.tabs [data-act=nav][data-v=history]');
  await page.click('[data-act=hmode][data-v=chart]');
  await expect(page.locator('.plus-teaser')).toBeVisible(); // locked again
  await page.click('.tabs [data-act=nav][data-v=settings]');
  await expect(page.locator('#plusSec')).toContainText('ran out on 31 Jan 2020');
  // A fresh code, with no end day, unlocks it again.
  await page.click('#plusSec [data-act=plusOpen]');
  await expect(page.locator('#sheet')).toContainText('ran out on 31 Jan 2020');
  await page.fill('#plus-code', await plusCode('Rita'));
  await page.click('#sheet [data-act=plusUnlock]');
  await expect(page.locator('#sheet .plus-ok')).toHaveText(
    'Unlocked for Rita. Thank you for supporting Frata!',
  );
});

test('a code with no end day, like every early one, keeps working', async ({ page }) => {
  await openApp(page);
  await typeCode(page, await plusCode('Rita'));
  await expect(page.locator('#sheet .plus-ok')).toHaveText(
    'Unlocked for Rita. Thank you for supporting Frata!',
  );
});
