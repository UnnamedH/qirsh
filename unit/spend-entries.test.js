/* Unit tests for the entries behind a slice of the spending chart: they are the ones its total adds up. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { entryValueIn } from '../js/core/money.js';
import { leftIn } from '../js/core/advances.js';
import { spendByCategory, spendEntries, sumIn } from '../js/core/ledger.js';

const state = {
  rate: 90000,
  settings: { weekStart: 1, display: 'USD' },
  accounts: [
    { id: 'wallet', name: 'Wallet' },
    { id: 'bank', name: 'Bank' },
  ],
  opening: {},
  categories: [
    { id: 'food', name: 'Food', type: 'expense' },
    { id: 'fuel', name: 'Fuel', type: 'expense' },
    { id: 'salary', name: 'Salary', type: 'income' },
  ],
  tx: [
    {
      id: '1',
      type: 'expense',
      date: '2026-11-03',
      currency: 'USD',
      amount: 10,
      categoryId: 'food',
      rate: 90000,
      createdAt: 1,
    },
    {
      id: '2',
      type: 'expense',
      date: '2026-11-05',
      currency: 'LBP',
      amount: 180000,
      categoryId: 'food',
      rate: 90000,
      account: 'bank',
      createdAt: 2,
    },
    {
      id: '3',
      type: 'expense',
      date: '2026-11-04',
      currency: 'USD',
      amount: 7,
      categoryId: 'fuel',
      rate: 90000,
      createdAt: 3,
    },
    {
      id: '4',
      type: 'expense',
      date: '2026-11-06',
      currency: 'USD',
      amount: 4,
      categoryId: 'gone',
      rate: 90000,
      createdAt: 4,
    },
    {
      id: '5',
      type: 'expense',
      date: '2026-10-30',
      currency: 'USD',
      amount: 99,
      categoryId: 'food',
      rate: 90000,
      createdAt: 5,
    },
    {
      id: '6',
      type: 'income',
      date: '2026-11-03',
      currency: 'USD',
      amount: 500,
      categoryId: 'salary',
      rate: 90000,
      createdAt: 6,
    },
    // $20 paid for someone, $5 paid back, then closed with the rest kept as spending in Food.
    {
      id: '7',
      type: 'advance',
      date: '2026-10-28',
      currency: 'USD',
      amount: 20,
      who: 'Sam',
      rate: 90000,
      closed: true,
      closedOn: '2026-11-08',
      keptCat: 'food',
      createdAt: 7,
    },
    {
      id: '8',
      type: 'repay',
      date: '2026-10-29',
      currency: 'USD',
      amount: 5,
      advanceId: '7',
      rate: 90000,
      createdAt: 8,
    },
    // Open, or closed in October: neither is November spending.
    {
      id: '9',
      type: 'advance',
      date: '2026-11-02',
      currency: 'USD',
      amount: 9,
      who: 'Li',
      rate: 90000,
      createdAt: 9,
    },
    {
      id: '10',
      type: 'advance',
      date: '2026-10-01',
      currency: 'USD',
      amount: 3,
      who: 'Jo',
      rate: 90000,
      closed: true,
      closedOn: '2026-10-09',
      keptCat: 'food',
      createdAt: 10,
    },
  ],
};
const nov = { start: new Date(2026, 10, 1), end: new Date(2026, 11, 1) };
const total = (list) =>
  list.reduce(
    (s, t) => s + (t.type === 'advance' ? leftIn(state, t, 'USD') : entryValueIn(t, 'USD', state.rate)),
    0,
  );

test('each slice is listed with exactly the entries that add up to it, newest first by their date', () => {
  for (const slice of spendByCategory(state, nov, 'USD')) {
    const list = spendEntries(state, nov, slice.id);
    assert.ok(Math.abs(total(list) - slice.total) < 0.005, 'slice ' + slice.id);
  }
  assert.deepEqual(
    spendEntries(state, nov, 'food').map((t) => t.id),
    ['2', '1', '7'],
  );
});

test('the slice for no known category has the entries in a deleted category', () => {
  assert.deepEqual(
    spendEntries(state, nov, null).map((t) => t.id),
    ['4'],
  );
});

test('one account only, and nothing for a category with no spending', () => {
  assert.deepEqual(
    spendEntries(state, nov, 'food', 'bank').map((t) => t.id),
    ['2'],
  );
  assert.ok(Math.abs(total(spendEntries(state, nov, 'food', 'bank')) - 2) < 0.005);
  assert.deepEqual(spendEntries(state, nov, 'salary'), [], 'income is not spending');
  assert.deepEqual(
    spendEntries(state, { start: new Date(2026, 8, 1), end: new Date(2026, 9, 1) }, 'food'),
    [],
  );
});

test('with no category given it is all spending, matching the total', () => {
  const all = spendEntries(state, nov, undefined);
  assert.deepEqual(
    all.map((t) => t.id),
    ['4', '2', '1', '3', '7'].sort((a, b) => {
      const ta = state.tx.find((t) => t.id === a);
      const tb = state.tx.find((t) => t.id === b);
      return tb.date.localeCompare(ta.date) || tb.createdAt - ta.createdAt;
    }),
  );
  assert.ok(Math.abs(total(all) - sumIn(state, nov, 'expense', null, 'USD')) < 0.005);
  assert.deepEqual(
    spendEntries(state, nov, undefined, 'bank').map((t) => t.id),
    ['2'],
  );
});
