/* The phone code maker (tools/code-maker.html): its codes are accepted by the app, and its own keys work. */
import { test, expect, openApp } from './helpers.js';
import fs from 'node:fs';

const TEST_KEY = JSON.parse(fs.readFileSync('tests/fixtures/plus-test-key.json', 'utf8'));

test('a code made on the page unlocks Plus in the app, whatever the name', async ({ page }) => {
  await page.goto('/tools/code-maker.html');
  await page.fill('#priv', JSON.stringify(TEST_KEY.private));
  await page.fill('#who', 'رنا الخوري');
  await page.click('#make');
  const code = (await page.textContent('#code')).trim();
  expect(code).toMatch(/^FRATA1-[\w-]+\.[\w-]+$/);

  await openApp(page);
  await page.click('.tabs [data-act=nav][data-v=settings]');
  await page.click('#plusSec [data-act=plusOpen]');
  await page.fill('#plus-code', code);
  await page.click('#sheet [data-act=plusUnlock]');
  await expect(page.locator('#sheet .plus-ok')).toContainText('رنا الخوري');
});

test('a bad key or a missing name is explained, and no code is shown', async ({ page }) => {
  await page.goto('/tools/code-maker.html');
  await page.click('#make');
  await expect(page.locator('#err')).toContainText("Type the buyer's name");
  await page.fill('#who', 'Rita');
  await page.fill('#priv', 'not a key');
  await page.click('#make');
  await expect(page.locator('#err')).toContainText('does not look like a key');
  await page.fill('#priv', JSON.stringify(TEST_KEY.private.d ? { ...TEST_KEY.private, d: undefined } : {}));
  await page.click('#make');
  await expect(page.locator('#err')).toContainText('not a private key');
  await expect(page.locator('#result')).toBeHidden();
});

test("a key made on the page signs codes the app's check accepts, and only with that key listed", async ({
  page,
}) => {
  await page.goto('/tools/code-maker.html');
  await page.click('#gen');
  const priv = await page.inputValue('#newpriv');
  const pub = JSON.parse(await page.inputValue('#newpub'));
  expect(Object.keys(pub).sort()).toEqual(['crv', 'kty', 'x', 'y']);
  await page.fill('#priv', priv);
  await page.fill('#who', 'Phone buyer');
  await page.click('#make');
  const code = (await page.textContent('#code')).trim();
  await openApp(page); // the maker's own page forbids loading anything, so check from the app's
  const verdicts = await page.evaluate(
    async ({ code, pub }) => {
      const { checkCodeAny } = await import('/js/core/plus.js');
      const s = crypto.subtle;
      return [await checkCodeAny(code, [pub], s), await checkCodeAny(code, [null], s)];
    },
    { code, pub },
  );
  expect(verdicts[0]).toMatchObject({ name: 'Phone buyer' });
  expect(verdicts[1]).toBeNull();
});

test('the page cannot send anything out', async ({ page }) => {
  await page.goto('/tools/code-maker.html');
  const csp = await page.getAttribute('meta[http-equiv=Content-Security-Policy]', 'content');
  expect(csp).toContain("default-src 'none'");
  expect(csp).toContain("connect-src 'none'");
  expect(csp).toContain("form-action 'none'");
});
