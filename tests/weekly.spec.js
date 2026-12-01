/* History → By category and Trends by week (Frata Plus): the Month/Week choice, its arrows and its numbers. */
import { test, expect, openApp, unlockPlus } from './helpers.js';

const open = async (page, mode) => {
  await page.click('.tabs [data-act=nav][data-v=history]');
  await page.click(`[data-act=hmode][data-v=${mode}]`);
};
const week = (page) => page.click('[data-act=hperiod][data-v=week]');
const heading = (page) => page.locator('#v-history .month-switch strong');

/* Today is Thursday 12 November 2026, so the week is Monday 9 to Sunday 15 November. Last week (2-8 Nov)
   had 30 + 10 by Thursday and a Saturday 100 after it; the week before that, one 40. */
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
      e('2026-10-27', 40, 'food'),
      e('2026-11-02', 30, 'food'),
      e('2026-11-04', 10, 'transport'),
      e('2026-11-07', 100, 'food'),
      e('2026-11-09', 20, 'food'),
      e('2026-11-11', 5, 'transport'),
    ];
  });
}

test('while locked there is no Month/Week choice, only the Plus card', async ({ page }) => {
  await openApp(page);
  await open(page, 'chart');
  await expect(page.locator('[data-act=hperiod]')).toHaveCount(0);
  await expect(page.locator('.plus-teaser')).toBeVisible();
});

test('the list has no Month/Week choice and stays by month', async ({ page }) => {
  await setUp(page);
  await unlockPlus(page);
  await page.click('.tabs [data-act=nav][data-v=history]');
  await expect(page.locator('[data-act=hperiod]')).toHaveCount(0);
  await expect(heading(page)).toHaveText('November 2026');
});

test('By category by week: this week, then the arrows go back a week at a time', async ({ page }) => {
  await setUp(page);
  await unlockPlus(page);
  await open(page, 'chart');
  await expect(page.locator('[data-act=hperiod][data-v=month]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.pie-total')).toContainText('165'); // November: 30+10+100+20+5
  await week(page);
  await expect(heading(page)).toHaveText('9–15 Nov 2026');
  await expect(page.locator('[data-act=month][data-v="-1"]')).toHaveAccessibleName('Previous week');
  await expect(page.locator('.pie-total')).toContainText('25');
  await expect(page.locator('#v-history .stat').first().locator('.amt')).toContainText('25');
  await expect(page.locator('#v-history .stat').nth(2).locator('.amt')).toHaveText('2'); // entries this week
  await page.click('[data-act=month][data-v="-1"]');
  await expect(heading(page)).toHaveText('2–8 Nov 2026');
  await expect(page.locator('.pie-total')).toContainText('140');
  await page.click('[data-act=month][data-v="-1"]');
  await expect(heading(page)).toHaveText('26 Oct–1 Nov 2026');
  await page.click('[data-act=month][data-v="-1"]');
  await expect(page.locator('#v-history')).toContainText('No spending this week.');
});

test('Trends by week: bars, the average, and this week against the same days of last week', async ({
  page,
}) => {
  await setUp(page);
  await unlockPlus(page);
  await open(page, 'trends');
  await week(page);
  await expect(page.locator('[data-act=tspan][data-v="6"]')).toHaveText('6 weeks');
  await expect(page.locator('[data-act=tspan][data-v="12"]')).toHaveText('12 weeks');
  const cols = page.locator('.trend-col');
  await expect(cols).toHaveCount(6);
  await expect(cols.last()).toHaveClass(/partial/);
  await expect(cols.last().locator('span')).toHaveText('9');
  await expect(page.locator('.trend-col.none')).toHaveCount(3); // before the first entry
  const facts = page.locator('.trend-facts');
  await expect(facts).toContainText('Average a week');
  await expect(facts).toContainText('$90'); // 40 and 140, the finished weeks
  await expect(facts).toContainText('So far this week');
  await expect(facts).toContainText('$25');
  await expect(facts).toContainText('$15 less than the same days of last week'); // 40 by Thursday last week
  const rows = page.locator('.trend-list .row');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText('9–15 Nov');
  await expect(rows.nth(0)).toContainText('(so far)');
  await expect(rows.nth(1)).toContainText('2–8 Nov');
  await expect(rows.nth(2)).toContainText('26 Oct–1 Nov');
  // The category choice and the 12-week span carry over, and the arrows move the whole chart by a week.
  await page.selectOption('#tcat', 'food');
  await page.click('[data-act=tspan][data-v="12"]');
  await expect(cols).toHaveCount(12);
  await expect(page.locator('#tcat')).toHaveValue('food');
  await page.click('[data-act=month][data-v="-1"]');
  await expect(heading(page)).toHaveText('2–8 Nov 2026');
  await expect(page.locator('.trend-list .row').first()).toContainText('2–8 Nov');
  await expect(page.locator('.trend-facts')).toContainText('$130'); // that week's food
  await expect(page.locator('.trend-facts')).toContainText('$90 more than 26 Oct–1 Nov'); // a finished week
});

test('going between Month, Week and the list keeps pointing at the same time', async ({ page }) => {
  await setUp(page);
  await unlockPlus(page);
  await open(page, 'chart');
  await week(page);
  await page.click('[data-act=month][data-v="-1"]');
  await page.click('[data-act=month][data-v="-1"]'); // the week of 26 Oct: its middle is in October
  await page.click('[data-act=hperiod][data-v=month]');
  await expect(heading(page)).toHaveText('October 2026');
  await week(page);
  await expect(heading(page)).toHaveText('28 Sep–4 Oct 2026'); // a month that isn't this one opens at its first day
  await page.click('[data-act=hmode][data-v=list]');
  await expect(heading(page)).toHaveText('October 2026');
  await page.click('[data-act=hmode][data-v=chart]');
  await expect(heading(page)).toHaveText('28 Sep–4 Oct 2026');
});

test('this month and this week go to each other, and a week with today in it keeps its month', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-11-30T09:00:00') }); // the week of 30 Nov holds both months
  await openApp(page);
  await unlockPlus(page);
  await open(page, 'chart');
  await week(page);
  await expect(heading(page)).toHaveText('30 Nov–6 Dec 2026');
  await page.click('[data-act=hperiod][data-v=month]');
  await expect(heading(page)).toHaveText('November 2026'); // today's month, though most of the week is December
  await week(page);
  await expect(heading(page)).toHaveText('30 Nov–6 Dec 2026');
});

test('a week starts on the day chosen in Settings', async ({ page }) => {
  await setUp(page);
  await unlockPlus(page);
  await page.evaluate(() => {
    window.__qirsh.state.settings.weekStart = 0;
  });
  await open(page, 'chart');
  await week(page);
  await expect(heading(page)).toHaveText('8–14 Nov 2026'); // Sunday to Saturday
});

test('opening an account shows this week again', async ({ page }) => {
  await setUp(page);
  await unlockPlus(page);
  await open(page, 'chart');
  await week(page);
  await page.click('[data-act=month][data-v="-1"]');
  await page.click('.tabs [data-act=nav][data-v=home]');
  await page.locator('[data-act=accView]').first().click();
  await expect(heading(page)).toHaveText('9–15 Nov 2026');
});
