/* By category: every category has its own colour, always the same one, and a slice can be picked to see its entries. */
import { test, expect, openApp, unlockPlus } from './helpers.js';

const open = async (page) => {
  await page.click('.tabs [data-act=nav][data-v=history]');
  await page.click('[data-act=hmode][data-v=chart]');
};
const slice = (page, id) => page.locator(`.pie circle[data-id="${id}"]`);
const colourOf = (page, id) => slice(page, id).getAttribute('style');

/* Today is Thursday 12 November 2026. Food and transport this month and last; fuel only last month. */
async function setUp(page) {
  await page.clock.install({ time: new Date('2026-11-12T12:00:00') });
  await openApp(page);
  await page.evaluate(() => {
    const s = window.__qirsh.state;
    const e = (date, amount, categoryId, note = '') => ({
      id: 'x' + date + categoryId + amount,
      type: 'expense',
      date,
      createdAt: 1,
      amount,
      currency: 'USD',
      categoryId,
      note,
      account: 'wallet',
      rate: s.rate,
    });
    s.tx = [
      e('2026-10-05', 50, 'food', 'October lunch'),
      e('2026-10-20', 30, 'coffee'),
      e('2026-11-02', 30, 'food', 'Sushi'),
      e('2026-11-04', 10, 'transport'),
      e('2026-11-09', 20, 'food', 'Pizza'),
      e('2026-11-11', 40, 'coffee'),
    ];
  });
  await unlockPlus(page);
}

test('a category is the same colour in every month and week, and different from the others', async ({
  page,
}) => {
  await setUp(page);
  await open(page);
  const nov = await colourOf(page, 'food');
  expect(nov).toContain('--cat-1'); // Food is orange
  expect(await colourOf(page, 'coffee')).toContain('--cat-9');
  const colours = await page.locator('.pie circle').evaluateAll((c) => c.map((x) => x.getAttribute('style')));
  expect(new Set(colours).size).toBe(colours.length);
  // The legend dot matches its slice.
  await expect(page.locator('.pie-row[data-id="food"] .pie-dot')).toHaveAttribute('style', nov);
  await page.click('[data-act=month][data-v="-1"]'); // October
  expect(await colourOf(page, 'food')).toBe(nov);
  await page.click('[data-act=month][data-v="1"]');
  await page.click('[data-act=hperiod][data-v=week]');
  expect(await colourOf(page, 'food')).toBe(nov);
});

test('picking a slice from the legend shows its share and just its entries, and picking it again lets go', async ({
  page,
}) => {
  await setUp(page);
  await open(page);
  const row = page.locator('.pie-row[data-id="food"]');
  await expect(row).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.pie-total')).toContainText('Spent');
  await row.click();
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.pie')).toHaveClass(/has-sel/);
  await expect(slice(page, 'food')).toHaveClass(/sel/);
  await expect(page.locator('.pie-total')).toContainText('Food');
  await expect(page.locator('.pie-total .pct')).toHaveText('50%'); // 50 of 100
  await expect(page.locator('.pie-total .amt')).toHaveText('$50');
  await expect(page.locator('#v-history .sec h3')).toHaveText('🍽️ Food · 2 entries');
  const rows = page.locator('#v-history .sec .row');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Pizza');
  await expect(rows.nth(1)).toContainText('Sushi');
  // Another category replaces it.
  await page.locator('.pie-row[data-id="coffee"]').click();
  await expect(page.locator('.pie-total .pct')).toHaveText('40%');
  await expect(page.locator('#v-history .sec .row')).toHaveCount(1);
  await expect(page.locator('.pie-row[data-id="food"]')).toHaveAttribute('aria-pressed', 'false');
  // Picking it again lets go.
  await page.locator('.pie-row[data-id="coffee"]').click();
  await expect(page.locator('.pie')).not.toHaveClass(/has-sel/);
  await expect(page.locator('#v-history .sec')).toHaveCount(0);
  await expect(page.locator('.pie-total')).toContainText('Spent');
});

test('tapping the ring itself picks the slice under the finger', async ({ page }) => {
  await setUp(page);
  await open(page);
  // The middle of the slice's arc, worked out from the way it is drawn: a dash on a ring that starts at the top.
  const spot = await page.evaluate(() => {
    const svg = document.querySelector('.pie svg');
    const box = svg.getBoundingClientRect();
    const c = document.querySelector('.pie circle[data-id="coffee"]');
    const len = parseFloat(c.getAttribute('stroke-dasharray'));
    const start = 25 - parseFloat(c.getAttribute('stroke-dashoffset'));
    const turn = ((start + len / 2) / 100) * 2 * Math.PI - Math.PI / 2;
    const r = (15.9155 / 42) * box.width;
    return {
      x: box.left + box.width / 2 + r * Math.cos(turn),
      y: box.top + box.height / 2 + r * Math.sin(turn),
    };
  });
  await page.mouse.click(spot.x, spot.y);
  await expect(slice(page, 'coffee')).toHaveClass(/sel/);
  await expect(page.locator('.pie-total .pct')).toHaveText('40%');
  // The middle of the ring lets taps through to nothing (it is not a slice), and does not clear the choice.
  const box = await page.locator('.pie svg').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(slice(page, 'coffee')).toHaveClass(/sel/);
});

test('the picked category stays while moving through weeks and months, and says so when there is nothing', async ({
  page,
}) => {
  await setUp(page);
  await open(page);
  await page.locator('.pie-row[data-id="food"]').click();
  await page.click('[data-act=month][data-v="-1"]'); // October
  await expect(page.locator('.pie-total .pct')).toHaveText('63%'); // 50 of 80, rounded
  await expect(page.locator('#v-history .sec .row')).toHaveCount(1);
  await expect(page.locator('#v-history .sec .row')).toContainText('October lunch');
  await page.click('[data-act=month][data-v="-1"]'); // September: nothing at all
  await expect(page.locator('.pie')).toHaveCount(1);
  await expect(page.locator('.pie-total .pct')).toHaveText('0%');
  await expect(page.locator('#v-history .sec')).toContainText('No Food spending this month.');
  // By week: this week has the Pizza.
  await page.click('[data-act=month][data-v="1"]');
  await page.click('[data-act=month][data-v="1"]');
  await page.click('[data-act=hperiod][data-v=week]');
  await expect(page.locator('#v-history .sec .row')).toHaveCount(1);
  await expect(page.locator('#v-history .sec .row')).toContainText('Pizza');
});

test('a picked entry opens to edit, and the choice is still there afterwards', async ({ page }) => {
  await setUp(page);
  await open(page);
  await page.locator('.pie-row[data-id="food"]').click();
  await page.locator('#v-history .sec .row', { hasText: 'Pizza' }).click();
  await expect(page.locator('#sheet')).toBeVisible();
  await page.click('#sheet [data-act=close]');
  await expect(slice(page, 'food')).toHaveClass(/sel/);
});

test('a category you add gets a colour of its own, which stays, and nobody else is repainted', async ({
  page,
}) => {
  await setUp(page);
  const before = await page.evaluate(() => window.__qirsh.state.categories.map((c) => [c.id, c.color]));
  expect(before.every(([, c]) => Number.isInteger(c))).toBe(true);
  await page.click('.tabs [data-act=nav][data-v=settings]');
  await page.click('[data-act=setPage][data-v=categories]');
  await page.fill('#newCatName', 'Pets');
  await page.fill('#newCatIcon', '🐶');
  await page.click('[data-act=addCat]');
  const after = await page.evaluate(() =>
    window.__qirsh.state.categories.map((c) => [c.id, c.color, c.name]),
  );
  expect(after.slice(0, before.length).map(([id, c]) => [id, c])).toEqual(before);
  const added = after[after.length - 1];
  expect(added[2]).toBe('Pets');
  const spending = await page.evaluate(() =>
    window.__qirsh.state.categories.filter((c) => c.type === 'expense').map((c) => c.color),
  );
  // Twelve spending categories had all twelve slots, so the thirteenth has to share one.
  expect(new Set(spending).size).toBe(12);
  // It survives a reload with the same colour.
  await page.reload();
  await page.waitForFunction(() => window.__qirsh);
  const again = await page.evaluate(
    () => window.__qirsh.state.categories.find((c) => c.name === 'Pets').color,
  );
  expect(again).toBe(added[1]);
});

test('older data with no colours gets them: the default categories keep their own, the rest are filled in', async ({
  page,
}) => {
  await openApp(page);
  const out = await page.evaluate(() => {
    const s = window.__qirsh.normalize({
      categories: [
        { id: 'food', name: 'Food', type: 'expense', icon: '🍽️' },
        { id: 'mine', name: 'Mine', type: 'expense', icon: '🎸' },
        { id: 'salary', name: 'Salary', type: 'income' },
        { id: 'broken', name: 'Broken', type: 'expense', color: 99 },
      ],
      tx: [],
    });
    return s.categories.map((c) => [c.id, c.color]);
  });
  const get = (id) => out.find(([x]) => x === id)[1];
  expect(get('food')).toBe(1);
  expect(get('salary')).toBe(5);
  for (const [, c] of out) expect(c).toBeGreaterThanOrEqual(0);
  for (const [, c] of out) expect(c).toBeLessThan(12);
  expect(new Set(['food', 'mine', 'broken'].map(get)).size).toBe(3);
});

test('deleting the picked category lets go of it', async ({ page }) => {
  await setUp(page);
  await page.evaluate(() => {
    window.__qirsh.state.categories.push({ id: 'zz', name: 'Zed', type: 'expense', icon: '🦓', color: 4 });
  });
  await open(page);
  await page.click('.tabs [data-act=nav][data-v=settings]');
  await page.click('[data-act=setPage][data-v=categories]');
  await page.click('[data-act=catEdit]');
  await page.click('[data-act=delCat][data-id=zz]');
  await page.click('[data-act=delCat][data-id=zz]');
  await page.click('.tabs [data-act=nav][data-v=history]');
  await expect(page.locator('.pie')).toBeVisible();
  await expect(page.locator('.pie')).not.toHaveClass(/has-sel/);
});

test('you can choose a category’s colour yourself, and the chart, the choice and a reload all agree', async ({
  page,
}) => {
  await setUp(page);
  await page.click('.tabs [data-act=nav][data-v=settings]');
  await page.click('[data-act=setPage][data-v=categories]');
  const dot = page.locator('[data-act=catColour][data-id=food]');
  await expect(dot).toHaveAccessibleName('Colour for Food: Orange');
  await expect(dot).toHaveAttribute('aria-expanded', 'false');
  await dot.click();
  await expect(dot).toHaveAttribute('aria-expanded', 'true');
  const choices = page.locator('.cat-swatches [data-act=setCatColour]');
  await expect(choices).toHaveCount(12);
  await expect(page.locator('.cat-swatches [aria-label=Orange]')).toHaveAttribute('aria-pressed', 'true');
  // A colour another spending category has is said so, but can still be picked.
  await expect(page.locator('.cat-swatches [aria-label="Brown, also used by Coffee"]')).toBeVisible();
  // Tapping the dot again closes the choices.
  await dot.click();
  await expect(choices).toHaveCount(0);
  await dot.click();
  await page.locator('.cat-swatches [aria-label^=Violet]').click();
  await expect(choices).toHaveCount(0);
  await expect(dot).toHaveAccessibleName('Colour for Food: Violet');
  expect(await page.evaluate(() => window.__qirsh.state.categories.find((c) => c.id === 'food').color)).toBe(
    6,
  );
  // The chart uses it, and it stays after a reload.
  await page.click('.tabs [data-act=nav][data-v=history]');
  await page.click('[data-act=hmode][data-v=chart]');
  expect(await colourOf(page, 'food')).toContain('--cat-6');
  await page.reload();
  await page.waitForFunction(() => window.__qirsh);
  expect(await page.evaluate(() => window.__qirsh.state.categories.find((c) => c.id === 'food').color)).toBe(
    6,
  );
});

test('two categories can share a colour if you want, and picking another is the only thing that moves it', async ({
  page,
}) => {
  await setUp(page);
  await page.click('.tabs [data-act=nav][data-v=settings]');
  await page.click('[data-act=setPage][data-v=categories]');
  await page.click('[data-act=catColour][data-id=coffee]');
  await page.locator('.cat-swatches [aria-label="Orange, also used by Food"]').click();
  const colours = await page.evaluate(() => {
    const c = window.__qirsh.state.categories;
    return [c.find((x) => x.id === 'food').color, c.find((x) => x.id === 'coffee').color];
  });
  expect(colours).toEqual([1, 1]);
  await page.reload();
  await page.waitForFunction(() => window.__qirsh);
  const after = await page.evaluate(() =>
    window.__qirsh.state.categories.filter((x) => ['food', 'coffee'].includes(x.id)).map((x) => x.color),
  );
  expect(after).toEqual([1, 1]);
});
