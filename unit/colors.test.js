/* Unit tests for category colours: each category keeps its own slot, and new ones avoid the slots in use. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_COLOURS, PALETTE_SIZE, pickColour, withColours } from '../js/core/colors.js';

const cat = (id, name, extra = {}) => ({ id, name, type: 'expense', ...extra });

test('the same emoji gives the same slot every time, and a multi-part emoji is one input', () => {
  assert.equal(pickColour('🍽️', []), pickColour('🍽️', []));
  assert.equal(pickColour('', []), pickColour('', []), 'no emoji and no name still gives a slot');
  const slot = pickColour('👨‍👩‍👧', []);
  assert.ok(Number.isInteger(slot) && slot >= 0 && slot < PALETTE_SIZE);
});

test('a new category never takes a slot that is in use, until every slot is', () => {
  const used = [];
  for (let i = 0; i < PALETTE_SIZE; i++) {
    const slot = pickColour('🛍️', used); // the same emoji each time: it has to move on
    assert.ok(!used.includes(slot), 'slot ' + slot + ' was free');
    used.push(slot);
  }
  assert.equal(new Set(used).size, PALETTE_SIZE);
  // All twelve are taken: it shares the least used one rather than failing.
  used.push(0, 0);
  assert.notEqual(pickColour('🛍️', used), 0);
});

test('the default categories each have their own slot, and spending has none in common', () => {
  const expense = [
    'food',
    'coffee',
    'groceries',
    'transport',
    'bills',
    'phone',
    'uni',
    'outing',
    'shopping',
    'health',
    'gifts',
    'other',
  ];
  assert.equal(new Set(expense.map((id) => DEFAULT_COLOURS[id])).size, expense.length);
  const income = ['salary', 'side', 'gift-in', 'other-in'];
  assert.equal(new Set(income.map((id) => DEFAULT_COLOURS[id])).size, income.length);
  const filled = withColours(expense.map((id) => cat(id, id)));
  assert.deepEqual(
    filled.map((c) => c.color),
    expense.map((id) => DEFAULT_COLOURS[id]),
  );
});

test('a colour that is already there is never changed, and running it again changes nothing', () => {
  const list = [
    cat('a', 'A', { color: 3 }),
    cat('b', 'B'),
    cat('c', 'C', { color: 3 }),
    cat('d', 'D', { color: 99 }),
  ];
  const once = withColours(list);
  assert.equal(once[0].color, 3);
  assert.equal(once[2].color, 3, 'two sharing a slot is left alone: nothing is recoloured');
  assert.ok(once[1].color !== 3 && once[3].color !== 3, 'the repaired ones avoid the slots in use');
  assert.ok(once.every((c) => Number.isInteger(c.color) && c.color >= 0 && c.color < PALETTE_SIZE));
  assert.deepEqual(withColours(once), once);
});

test('adding or removing a category leaves the others as they were', () => {
  const base = withColours([
    cat('food', 'Food'),
    cat('x1', 'Pets', { icon: '🐶' }),
    cat('x2', 'Gym', { icon: '🏋️' }),
  ]);
  const more = withColours([...base, cat('x3', 'Books', { icon: '📚' })]);
  assert.deepEqual(more.slice(0, 3), base);
  assert.ok(!base.some((c) => c.color === more[3].color), 'the new one is not a copy of any other');
  assert.deepEqual(
    withColours(more.filter((c) => c.id !== 'x2')).map((c) => c.color),
    [more[0].color, more[1].color, more[3].color],
  );
});

test('income is its own pool: it does not use up spending slots', () => {
  const list = withColours([
    cat('i1', 'Salary', { type: 'income', icon: '💼' }),
    cat('e1', 'Food', { icon: '🍽️' }),
  ]);
  const food = withColours([cat('e1', 'Food', { icon: '🍽️' })]);
  assert.equal(list[1].color, food[0].color, 'the same spending colour with or without an income category');
});
