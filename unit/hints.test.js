/* Unit tests for the smart reminder's "usual expenses not added yet today". Run with `npm run test:unit`. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_HOUR, usualHour, usualMissing } from '../js/core/hints.js';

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

/** An entry added on a day `back` days ago at `hour` o'clock, local time. */
const added = (back, hour) => {
  const d = new Date(2026, 11, 21 - back, hour, 15);
  return { createdAt: d.getTime() };
};
const NOW = new Date(2026, 11, 21, 23, 0).getTime();

test('the reminder hour: 8 pm until there is a habit to learn from', () => {
  assert.equal(usualHour([], NOW), DEFAULT_HOUR);
  assert.equal(usualHour([added(1, 13), added(2, 13), added(3, 13)], NOW), DEFAULT_HOUR, 'too few entries');
  const oneDay = [10, 11, 12, 13, 14].map((h) => added(1, h));
  assert.equal(usualHour(oneDay, NOW), DEFAULT_HOUR, 'one busy day is not a habit');
});

test('the reminder hour comes an hour after when entries are usually added', () => {
  const lunch = [1, 2, 3, 4, 5, 6].map((b) => added(b, 13));
  assert.equal(usualHour(lunch, NOW), 14);
  const mixed = [
    added(1, 8),
    added(2, 8),
    added(3, 8),
    added(4, 12),
    added(5, 12),
    added(6, 12),
    added(7, 12),
    added(8, 19),
  ];
  assert.equal(usualHour(mixed, NOW), 13, 'most entries are in by 12, so a little after');
});

test('the reminder hour stays between 9 am and 10 pm, and ignores old or future entries', () => {
  assert.equal(
    usualHour(
      [1, 2, 3, 4, 5].map((b) => added(b, 6)),
      NOW,
    ),
    9,
  );
  assert.equal(
    usualHour(
      [1, 2, 3, 4, 5].map((b) => added(b, 23)),
      NOW,
    ),
    22,
  );
  const old = [70, 71, 72, 73, 74].map((b) => added(b, 11));
  assert.equal(usualHour(old, NOW), DEFAULT_HOUR);
  assert.equal(usualHour([{}, { createdAt: NaN }, { createdAt: NOW + 1e9 }], NOW), DEFAULT_HOUR);
});
