import { test, expect, openApp, openEntryMore, setHistFilter, pickCat } from './helpers.js';

/** Wallet total in USD, overall budget spent, and whether Home shows "Owed to you". */
const money = (page) =>
  page.evaluate(() => {
    const q = window.__qirsh;
    const s = q.state;
    const overall = s.budgets.find((b) => !b.categoryId);
    return {
      wallet: Math.round(q.combinedUSD(q.balances().wallet) * 100) / 100,
      walletLBP: q.balances().wallet.LBP,
      spent: overall ? Math.round(q.budgetStatus(overall).spent * 100) / 100 : 0,
      owedShown: [...document.querySelectorAll('#v-home h2')].some((h) =>
        h.textContent.startsWith('Owed to you'),
      ),
    };
  });
const owedList = (page) =>
  page.locator('#v-home .sec', { has: page.locator('h2', { hasText: 'Owed to you' }) }).locator('.list');
const monthStats = (page) => page.locator('#v-home .stats').innerText();

test('example data shows the scouts entry with $40 still owed', async ({ page }) => {
  await openApp(page);
  await expect(owedList(page)).toContainText('Scouts');
  await expect(owedList(page)).toContainText('$40');
});

test('paying for others stays out of budgets; paybacks are not income', async ({ page }) => {
  await openApp(page);
  await page.click('[data-act=clearSample]');
  await page.evaluate(() => {
    const s = window.__qirsh.state;
    s.opening.wallet = { USD: 500, LBP: 0 };
    s.budgets.push({ id: 'B', categoryId: null, period: 'month', amount: 200, currency: 'USD' });
  });
  await page.click('[data-act=nav][data-v=settings]');
  await page.click('[data-act=nav][data-v=home]');
  expect(await money(page)).toMatchObject({ wallet: 500, spent: 0, owedShown: false });

  // Add the entry
  await page.click('#fab');
  await page.fill('#f-pay0', '100');
  await openEntryMore(page);
  await page.click('[data-act=fadv]');
  await expect(page.locator('#f-who')).toHaveCount(1);
  await expect(page.locator('[data-act=fcat]')).toHaveCount(0);
  await page.click('[data-act=fsave]');
  await expect(page.locator('#f-err')).toHaveText('Who will pay you back?');
  await page.fill('#f-who', 'Scouts');
  await page.fill('#f-note', 'Camp supplies');
  await page.click('[data-act=fsave]');
  expect(await money(page)).toMatchObject({ wallet: 400, spent: 0, owedShown: true });
  expect(await monthStats(page)).toMatch(/SPENT\s*\$0\s*EARNED\s*\$0/i);

  // $60 back, prefilled with the full amount first
  await page.click('#v-home [data-act=newRepay]');
  await expect(page.locator('#f-pay0')).toHaveValue('100');
  await page.fill('#f-pay0', '60');
  await page.click('[data-act=rsave]');
  expect(await money(page)).toMatchObject({ wallet: 460, spent: 0 });
  await expect(owedList(page)).toContainText('$40');
  expect(await monthStats(page)).toMatch(/EARNED\s*\$0/i);

  // 1,790,000 LL back ($20 at the default rate)
  await page.click('#v-home [data-act=newRepay]');
  await page.click('#sheet [data-act=lcur][data-v=LBP]');
  await page.fill('#f-pay0', '1790');
  await page.click('[data-act=rsave]');
  expect((await money(page)).walletLBP).toBe(1790000);
  await expect(owedList(page)).toContainText('$20');

  // The entry sheet lists the paybacks; closing keeps the rest as Gifts spending
  await page.click('#v-home .row-btn[data-act=editTx]');
  const block = page.locator('#sheet .card');
  await expect(block).toContainText('$80');
  await expect(block).toContainText('$20 still owed');
  await page.click('[data-act=keepRest]');
  await page.click('#sheet [data-act=closeAdv][data-v=gifts]');
  expect(await money(page)).toMatchObject({ spent: 20, owedShown: false });
  const gifts = await page.evaluate(
    () =>
      window.__qirsh.budgetStatus({ categoryId: 'gifts', period: 'month', amount: 100, currency: 'USD' })
        .spent,
  );
  expect(Math.round(gifts)).toBe(20);
  await page.click('[data-act=reopenAdv]');
  expect(await money(page)).toMatchObject({ spent: 0, owedShown: true });

  // Cannot turn the switch off while paybacks exist
  await page.click('[data-act=fadv]');
  await pickCat(page, 'food');
  await page.click('[data-act=fsave]');
  await expect(page.locator('#f-err')).toContainText('paybacks recorded');
  await page.click('#sheet .sheet-head [data-act=close]');

  // History: not under Out, both kinds under Moves; a payback opens its own sheet
  await page.click('[data-act=nav][data-v=history]');
  await setHistFilter(page, 'expense');
  await expect(page.locator('#histList .row')).toHaveCount(0);
  await setHistFilter(page, 'transfer');
  await expect(page.locator('#histList')).toContainText('Camp supplies');
  await expect(page.locator('#histList')).toContainText('Paid back by Scouts');
  await setHistFilter(page, 'all');
  await page.locator('#histList .row', { hasText: '+$60' }).click();
  await expect(page.locator('#sheet h2')).toHaveText('Edit payback');
  await page.click('#sheet .sheet-head [data-act=close]');

  // Deleting the entry removes its paybacks; undo restores all three
  await page.click('[data-act=nav][data-v=home]');
  await page.click('#v-home .row-btn[data-act=editTx]');
  await page.click('[data-act=fdel]');
  await page.click('[data-act=fdel]');
  expect(await page.evaluate(() => window.__qirsh.state.tx.length)).toBe(0);
  expect((await money(page)).wallet).toBe(500);
  await expect(page.locator('#toast')).toContainText('with 2 paybacks');
  await page.click('#toast [data-act=undo]');
  expect(await page.evaluate(() => window.__qirsh.state.tx.length)).toBe(3);
});

/** A fresh start with $100 and no LL in the wallet, at the default rate of 89,500. */
async function freshWallet(page, style) {
  await openApp(page);
  await page.click('[data-act=clearSample]');
  await page.evaluate((style) => {
    window.__qirsh.state.opening.wallet = { USD: 100, LBP: 0 };
    window.__qirsh.state.settings.entryStyle = style;
  }, style);
}

const lastTx = (page) => page.evaluate(() => window.__qirsh.state.tx.at(-1));
const wallet = (page) => page.evaluate(() => window.__qirsh.balances().wallet);

test('paid + change: the change stays when switching to someone will pay me back', async ({ page }) => {
  await freshWallet(page, 'paid');
  await page.click('#fab');
  await page.click('#sheet [data-act=lcur][data-v=USD]');
  await page.fill('#f-pay0', '20');
  await page.click('[data-act=ladd][data-k=back]');
  await page.click('#sheet [data-act=lcur][data-k=back][data-v=USD]');
  await page.fill('#f-back0', '5');
  await openEntryMore(page);
  await page.click('[data-act=fadv]');
  await expect(page.locator('#f-back0'), 'the change is still there').toHaveValue('5');
  await expect(page.locator('#f-preview')).toContainText('Costs $15');
  await page.fill('#f-who', 'Scouts');
  await page.click('[data-act=fsave]');

  expect(await lastTx(page)).toMatchObject({
    type: 'advance',
    amount: 20,
    currency: 'USD',
    back: { USD: 5, LBP: 0 },
  });
  expect(await wallet(page)).toEqual({ USD: 85, LBP: 0 });
  expect((await money(page)).spent).toBe(0);
  await expect(owedList(page)).toContainText('$15');

  // Paying it back is prefilled with what it actually cost
  await page.click('#v-home [data-act=newRepay]');
  await expect(page.locator('#f-pay0')).toHaveValue('15');
  await page.click('#sheet .sheet-head [data-act=close]');

  // History shows what it cost and how it was paid; reopening keeps the change line
  await page.click('[data-act=nav][data-v=history]');
  const row = page.locator('#histList .row', { hasText: 'Paid for Scouts' });
  await expect(row).toContainText('paid $20 · $5 back');
  await row.click();
  await expect(page.locator('#f-back0')).toHaveValue('5');
  await expect(page.locator('[data-act=fadv]')).toHaveAttribute('aria-pressed', 'true');
});

test('price first: an LL price paid in $ keeps its change with pay me back', async ({ page }) => {
  await freshWallet(page, 'price');
  await page.click('#fab');
  await page.click('#sheet [data-act=lcur][data-v=LBP]');
  await page.fill('#f-pay0', '1350');
  await page.click('[data-act=paidAdd]');
  await page.fill('#f-paid', '20');
  await expect(page.locator('#f-adj')).toHaveValue('440');
  await openEntryMore(page);
  await page.click('[data-act=fadv]');
  await expect(page.locator('#f-paid'), 'what was paid is still there').toHaveValue('20');
  await expect(page.locator('#f-adj'), 'and so is the change').toHaveValue('440');
  await page.fill('#f-who', 'Scouts');
  await page.click('[data-act=fsave]');

  expect(await lastTx(page)).toMatchObject({
    type: 'advance',
    amount: 20,
    currency: 'USD',
    priceCur: 'LBP',
    back: { USD: 0, LBP: 440000 },
    rate: 89500,
  });
  expect(await wallet(page)).toEqual({ USD: 80, LBP: 440000 });
  // Owed in the price's currency, the amount it actually cost
  await expect(owedList(page)).toContainText('1,350,000 LL');
  await page.click('#v-home [data-act=newRepay]');
  await expect(page.locator('#sheet [data-act=lcur][aria-pressed=true]')).toHaveAttribute('data-v', 'LBP');
  await expect(page.locator('#f-pay0')).toHaveValue('1350');
});

test('Owed to you shows each person once with their total, and their entries on a tap', async ({ page }) => {
  await openApp(page);
  await page.click('[data-act=clearSample]');
  await page.evaluate(() => {
    const s = window.__qirsh.state;
    const adv = (id, who, date, amount, currency = 'USD', note = '') => ({
      id,
      type: 'advance',
      who,
      date,
      amount,
      currency,
      note,
      rate: 89500,
      account: 'wallet',
      createdAt: 1,
    });
    s.tx.push(
      adv('r1', 'Rami', '2026-12-01', 10, 'USD', 'Pizza'),
      adv('r2', 'rami ', '2026-11-30', 5, 'USD', 'Taxi'),
      adv('s1', 'Sara', '2026-12-02', 900000, 'LBP', 'Printing'),
    );
  });
  await page.click('[data-act=nav][data-v=settings]');
  await page.click('[data-act=nav][data-v=home]');

  const list = owedList(page);
  const rami = list.locator('[data-act=owedPerson]');
  await expect(rami).toHaveCount(1);
  await expect(rami).toContainText('Rami');
  await expect(rami).toContainText('2 entries');
  await expect(rami).toContainText('$15');
  await expect(rami).toHaveAttribute('aria-expanded', 'false');
  // Sara has one entry, so it is that entry's own row with its Paid back button.
  await expect(list.locator('[data-act=newRepay]')).toHaveCount(1);
  await expect(list).toContainText('900,000 LL');

  await rami.click();
  await expect(rami).toHaveAttribute('aria-expanded', 'true');
  const items = list.locator('.owed-items .row');
  await expect(items).toHaveCount(2);
  // Newest first; the name, typed slightly differently, still matched.
  await expect(items.first()).toContainText('Pizza');
  await expect(items.nth(1)).toContainText('Taxi');
  await expect(items.nth(1)).toContainText('$5');

  // Paying one back in full leaves Rami with one entry, shown as a plain row.
  await items.first().locator('[data-act=newRepay]').click();
  await expect(page.locator('#f-pay0')).toHaveValue('10');
  await page.click('[data-act=rsave]');
  await expect(list.locator('[data-act=owedPerson]')).toHaveCount(0);
  await expect(list.locator('[data-act=newRepay]')).toHaveCount(2);
  await expect(list).toContainText('Taxi');
});
