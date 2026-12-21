/* Unit tests for the smart reminder's "usual expenses not added yet today". Run with `npm run test:unit`. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { usualMissing } from '../js/core/hints.js';

const categories = [
  { id: 'coffee', name: 'Coffee', type: 'expense', icon: '☕' },
  { id: 'fuel', name: 'Fuel', type: 'expense', icon: '⛽' },
  { id: 'pay', name: 'Salary', type: 'income' },
];
const e = (categoryId, date, extra = {}) => ({ type: 'expense', categoryId, date, ...extra });
const habit = (id, days) => days.map((d) => e(id, '2026-12-' + d));
const TODAY = '2026-12-21';

test('a category spent on often lately is named when nothing is added for it today', () => {
  const tx = [...habit('coffee', ['10', '12', '15', '18']), e('fuel', '2026-12-18')];
  assert.deepEqual(usualMissing({ tx, categories }, TODAY), [{ name: 'Coffee', icon: '☕' }]);
});

test('already added today, or not often enough, or too long ago: nothing to say', () => {
  const done = [...habit('coffee', ['10', '12', '15', '18']), e('coffee', TODAY)];
  assert.deepEqual(usualMissing({ tx: done, categories }, TODAY), []);
  assert.deepEqual(usualMissing({ tx: habit('coffee', ['10', '12', '15']), categories }, TODAY), []);
  assert.deepEqual(
    usualMissing(
      {
        tx: habit('coffee', ['01', '02', '03', '04']).map((t) => ({
          ...t,
          date: t.date.replace('-12-', '-10-'),
        })),
        categories,
      },
      TODAY,
    ),
    [],
  );
});

test('four entries on one day is a one-off, not a habit', () => {
  const tx = habit('coffee', ['15', '15', '15', '15']);
  assert.deepEqual(usualMissing({ tx, categories }, TODAY), []);
});

test('most frequent first, at most two, and corrections and income are ignored', () => {
  const tx = [
    ...habit('fuel', ['10', '11', '12', '13', '14']),
    ...habit('coffee', ['10', '12', '15', '18']),
    ...habit('pay', ['10', '12', '15', '18']),
  ];
  assert.deepEqual(
    usualMissing({ tx, categories }, TODAY).map((c) => c.name),
    ['Fuel', 'Coffee'],
  );
  assert.deepEqual(usualMissing({ tx, categories }, TODAY, 1).length, 1);
  const fixes = habit('coffee', ['10', '12', '15', '18']).map((t) => ({ ...t, correction: true }));
  assert.deepEqual(usualMissing({ tx: fixes, categories }, TODAY), []);
});
