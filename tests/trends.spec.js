/* History → Trends (Frata Plus): spending month by month, this month against last, and what changed. */
import { test, expect, openApp, unlockPlus } from './helpers.js';

const toTrends = async (page) => {
  await page.click('.tabs [data-act=nav][data-v=history]');
  await page.click('[data-act=hmode][data-v=trends]');
};

/* Today is 12 November 2026. Aug and Sep were 100 each, Oct 120 (30 of it after the 12th), and Nov so far 70. */
async function setUp(page) {
  await page.clock.install({ time: new Date('2026-11-12T12:00:00') });
  await openApp(page);
  await page.evaluate(() => {
    const s = window.__qirsh.state;
    const e = (date, amount, categoryId) => ({
      id: 'x' + date + categoryId,
      type: 'expense',
      date,
      createdAt: 1,
      amount,
      currency: 'USD',
      categoryId,
      account: 'wallet',
      rate: s.rate,
    });
    s.tx = [
      e('2026-08-05', 100, 'food'),
      e('2026-09-05', 60, 'food'),
      e('2026-09-20', 40, 'transport'),
      e('2026-10-03', 90, 'food'),
      e('2026-10-20', 30, 'transport'),
      e('2026-11-02', 30, 'food'),
      e('2026-11-10', 40, 'transport'),
    ];
  });
}

test('while locked, Trends shows what Plus adds instead', async ({ page }) => {
  await openApp(page);
  await toTrends(page);
  await expect(page.locator('.plus-teaser')).toContainText('Trends');
  await expect(page.locator('.trends')).toHaveCount(0);
  await page.click('.plus-teaser [data-act=plusOpen]');
  await expect(page.locator('#sheet')).toContainText('Trends: your spending month by month');
});

test('six months of bars, the latest still going on, and months before the first entry left out', async ({
  page,
}) => {
  await setUp(page);
  await unlockPlus(page);
  await toTrends(page);
  const cols = page.locator('.trend-col');
  await expect(cols).toHaveCount(6);
  await expect(page.locator('.trend-col.partial')).toHaveCount(1);
  await expect(cols.last()).toHaveClass(/partial/);
  await expect(page.locator('.trend-col.none')).toHaveCount(2); // June and July: before the first entry
  await expect(cols.nth(4).locator('.trend-bar')).toHaveAttribute('style', /height:100%/); // October, the biggest
  // The numbers as text, newest first, with no empty months.
  const rows = page.locator('.trend-list .row');
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toContainText('Nov (so far)');
  await expect(rows.first()).toContainText('$70');
  await expect(rows.nth(1)).toContainText('$120');
  // The average counts finished months only: (100 + 100 + 120) / 3.
  await expect(page.locator('.trend-facts')).toContainText('Average a month$106.67');
  await page.click('[data-act=tspan][data-v="12"]');
  await expect(cols).toHaveCount(12);
  await expect(rows).toHaveCount(4);
});

test('this month is set against the same days of last month, and the biggest changes are listed', async ({
  page,
}) => {
  await setUp(page);
  await unlockPlus(page);
  await toTrends(page);
  // 70 by the 12th against 90 by the 12th of October (the 30 on the 20th isn't counted yet).
  await expect(page.locator('.trend-facts')).toContainText('So far this month$70');
  await expect(page.locator('.trend-facts')).toContainText('$20 less than the same days of October');
  const changes = page.locator('.sec', { hasText: 'Biggest changes so far' }).locator('.row');
  await expect(changes).toHaveCount(2);
  await expect(changes.first()).toContainText('Food');
  await expect(changes.first()).toContainText('$90 → $30');
  await expect(changes.first()).toContainText('−$60');
  await expect(changes.nth(1)).toContainText('+$40');
});

test('one category: its own bars and average, and no list of changes', async ({ page }) => {
  await setUp(page);
  await unlockPlus(page);
  await toTrends(page);
  await page.selectOption('#tcat', 'transport');
  await expect(page.locator('#tcat')).toHaveValue('transport');
  await expect(page.locator('.trend-facts')).toContainText('Average a month$23.33'); // (0 + 40 + 30) / 3
  await expect(page.locator('.trend-facts')).toContainText('$40 more than the same days of October');
  await expect(page.locator('.trend-list .row .amt.in')).toHaveCount(0); // income says nothing here
  await expect(page.getByText('Biggest changes')).toHaveCount(0);
  // The choice stays across the month arrows.
  await page.click('[data-act=month][data-v="-1"]');
  await expect(page.locator('#tcat')).toHaveValue('transport');
});

test('the month arrows move the end of the chart, and a finished month is set against the whole month before', async ({
  page,
}) => {
  await setUp(page);
  await unlockPlus(page);
  await toTrends(page);
  await page.click('[data-act=month][data-v="-1"]');
  await expect(page.locator('.trend-col.partial')).toHaveCount(0);
  await expect(page.locator('.trend-facts')).toContainText('October$120');
  await expect(page.locator('.trend-facts')).toContainText('$20 more than September');
  await expect(page.locator('.trend-col').last().locator('span')).toHaveText('Oct');
});

test('a stretch with nothing spent says so', async ({ page }) => {
  await setUp(page);
  await page.evaluate(() => (window.__qirsh.state.tx = []));
  await unlockPlus(page);
  await toTrends(page);
  await expect(page.locator('.trends .empty')).toHaveText('Nothing spent in these months.');
});

test('amounts blur with the eye', async ({ page }) => {
  await setUp(page);
  await unlockPlus(page);
  await page.click('[data-act=toggleHide]');
  await toTrends(page);
  await expect(page.locator('.trend-facts .amt').first()).toHaveCSS('filter', /blur/);
  await expect(page.locator('.trend-list .amt').first()).toHaveCSS('filter', /blur/);
});

test('bars are drawn in proportion, even when the months are close to the biggest', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-11-12T12:00:00') });
  await openApp(page);
  await page.evaluate(() => {
    const s = window.__qirsh.state;
    const e = (date, amount) => ({
      id: 'x' + date,
      type: 'expense',
      date,
      createdAt: 1,
      amount,
      currency: 'USD',
      categoryId: 'food',
      account: 'wallet',
      rate: s.rate,
    });
    // 300, 310, 290, 305 and 320: all within 10% of the biggest, which used to be drawn the same height.
    s.tx = [
      e('2026-06-05', 150),
      e('2026-07-05', 300),
      e('2026-08-05', 310),
      e('2026-09-05', 290),
      e('2026-10-05', 320),
      e('2026-11-05', 305),
    ];
  });
  await unlockPlus(page);
  await toTrends(page);
  const heights = await page
    .locator('.trend-bar')
    .evaluateAll((bars) => bars.map((b) => b.getBoundingClientRect().height));
  const slot = await page
    .locator('.trend-slot')
    .first()
    .evaluate((s) => s.getBoundingClientRect().height);
  const spent = [150, 300, 310, 290, 320, 305];
  // The tallest reaches the top of its slot, and every bar is its share of that.
  expect(heights[4]).toBeCloseTo(slot, 0);
  heights.forEach((h, i) => expect(h).toBeCloseTo((spent[i] / 320) * slot, 0));
  expect(new Set(heights.map((h) => Math.round(h))).size).toBe(spent.length);
});

const picked = (page) => page.locator('#trendEntries');

test('tapping a bar shows that month’s entries under the chart, and tapping it again puts them away', async ({
  page,
}) => {
  await setUp(page);
  await unlockPlus(page);
  await toTrends(page);
  // Only months with something spent can be tapped: June and July are empty.
  await expect(page.locator('.trend-col[data-act=trendSel]')).toHaveCount(4);
  await expect(picked(page)).toHaveCount(0);
  await page.locator('.trend-col').nth(4).click(); // October
  // It stays in Trends: the bar stands out, the others fade, and the entries are right under the chart.
  await expect(page.locator('[data-act=hmode][data-v=trends]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.trend-col').nth(4)).toHaveClass(/sel/);
  await expect(page.locator('.trend-bars')).toHaveClass(/has-sel/);
  await expect(picked(page).locator('h3')).toHaveText('October 2026 · 2 entries');
  await expect(picked(page).locator('.row')).toHaveCount(2); // 90 of food and 30 of transport
  // The date at the top is where the chart ends, and does not move.
  await expect(page.locator('#v-history .month-switch strong')).toHaveText('November 2026');
  await page.locator('.trend-col').nth(4).click();
  await expect(picked(page)).toHaveCount(0);
  await expect(page.locator('.trend-bars')).not.toHaveClass(/has-sel/);
});

test('tapping another bar switches to it, and a month in the list below does the same, as a real button', async ({
  page,
}) => {
  await setUp(page);
  await unlockPlus(page);
  await toTrends(page);
  await page.locator('.trend-col').nth(4).click(); // October
  const sep = page.locator('.trend-list button.row', { hasText: 'Sep' });
  await expect(sep).toHaveAttribute('aria-pressed', 'false');
  await sep.click();
  await expect(picked(page).locator('h3')).toHaveText('September 2026 · 2 entries');
  await expect(page.locator('.trend-list button.row', { hasText: 'Sep' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('.trend-list button.row', { hasText: 'Oct' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await page.locator('.trend-col').nth(3).click(); // the same one again
  await expect(picked(page)).toHaveCount(0);
});

test('with one category chosen, the entries under a bar are just that category’s', async ({ page }) => {
  await setUp(page);
  await unlockPlus(page);
  await toTrends(page);
  await page.selectOption('#tcat', 'food');
  await page.locator('.trend-col').nth(4).click(); // October
  await expect(picked(page).locator('h3')).toHaveText('🍽️ Food, October 2026 · 1 entry');
  await expect(picked(page).locator('.row')).toHaveCount(1);
  // Changing the category keeps the month and shows the new category's entries.
  await page.selectOption('#tcat', 'transport');
  await expect(picked(page).locator('h3')).toHaveText('🚌 Transport, October 2026 · 1 entry');
});

test('Open in list goes on to the full list for that month', async ({ page }) => {
  await setUp(page);
  await unlockPlus(page);
  await toTrends(page);
  await page.locator('.trend-col').nth(4).click();
  await picked(page).locator('[data-act=trendList]').click();
  await expect(page.locator('[data-act=hmode][data-v=list]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-act=hfilter][data-v=expense]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#v-history .month-switch strong')).toHaveText('October 2026');
  await expect(page.locator('#histList .row')).toHaveCount(2);
});

test('with a category chosen, Open in list goes to By category with it picked', async ({ page }) => {
  await setUp(page);
  await unlockPlus(page);
  await toTrends(page);
  await page.selectOption('#tcat', 'food');
  await page.locator('.trend-col').nth(4).click();
  await picked(page).locator('[data-act=trendList]').click();
  await expect(page.locator('[data-act=hmode][data-v=chart]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.pie circle.sel')).toHaveAttribute('data-id', 'food');
});

test('a picked entry opens to edit, and the bar is still picked afterwards', async ({ page }) => {
  await setUp(page);
  await unlockPlus(page);
  await toTrends(page);
  await page.locator('.trend-col').nth(4).click();
  await picked(page).locator('.row').first().click();
  await expect(page.locator('#sheet')).toBeVisible();
  await page.click('#sheet [data-act=close]');
  await expect(picked(page).locator('h3')).toHaveText('October 2026 · 2 entries');
});

test('a bar picked and then scrolled out of the chart, or the span changed, shows nothing stale', async ({
  page,
}) => {
  await setUp(page);
  await unlockPlus(page);
  await toTrends(page);
  await page.locator('.trend-col').nth(1).click(); // July: nothing, so not tappable; pick August instead
  await page.locator('.trend-col').nth(2).click();
  await expect(picked(page).locator('h3')).toContainText('August 2026');
  // Moving the chart so August is no longer among the bars drops the entries.
  for (let i = 0; i < 6; i++) await page.click('[data-act=month][data-v="1"]');
  await expect(picked(page)).toHaveCount(0);
});
