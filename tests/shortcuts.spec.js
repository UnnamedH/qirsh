/* Home-screen shortcuts: #add and #income open a new entry, once, and the manifest offers them. */
import { test, expect, openApp } from './helpers.js';
import fs from 'node:fs';

const title = (page) => page.locator('#sheet .sheet-head h2');

test('frata.cc/#add opens a new expense, and a reload does not open it again', async ({ page }) => {
  await openApp(page);
  await page.goto('/manifest.webmanifest'); // a cold start, as from the home screen
  await page.goto('/#add');
  await page.waitForFunction(() => window.__qirsh);
  await expect(title(page)).toHaveText('New entry');
  expect(new URL(page.url()).hash).toBe('');
  await expect(page.locator('#sheet [data-act=ftype][data-v=expense]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.click('#sheet [data-act=close]');
  await page.reload();
  await page.waitForFunction(() => window.__qirsh);
  await expect(page.locator('#sheet')).toBeHidden();
});

test('#income opens a new income entry', async ({ page }) => {
  await openApp(page);
  await page.goto('/manifest.webmanifest');
  await page.goto('/#income');
  await page.waitForFunction(() => window.__qirsh);
  await expect(title(page)).toHaveText('New entry');
  await expect(page.locator('#sheet [data-act=ftype][data-v=income]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('a shortcut tapped while the app is open opens the entry too', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    location.hash = '#add';
  });
  await expect(title(page)).toHaveText('New entry');
  await page.click('#sheet [data-act=close]');
  await page.evaluate(() => {
    location.hash = '#income';
  });
  await expect(page.locator('#sheet [data-act=ftype][data-v=income]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('the manifest lists both shortcuts, and every colour keeps them', () => {
  for (const f of [
    'manifest.webmanifest',
    ...fs.readdirSync('.').filter((n) => /^manifest-.+\.webmanifest$/.test(n)),
  ]) {
    const m = JSON.parse(fs.readFileSync(f, 'utf8'));
    for (const sc of m.shortcuts) expect(sc.icons.length, `${f} ${sc.name} has an icon`).toBe(1);
    expect(
      m.shortcuts.map((s) => [s.name, s.url]),
      f,
    ).toEqual([
      ['Add expense', './#add'],
      ['Add income', './#income'],
    ]);
  }
});
