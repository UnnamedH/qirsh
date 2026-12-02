/* Each category's own colour: a slot in a fixed palette, kept with the category so it never changes. Pure. */

/* The palette (css/styles.css, --cat-0 to --cat-11) has 12 slots. The order matters: slots that sit next to each
   other are the pairs most likely to meet, so they were checked to stay apart for people with colour-blindness
   as well (the first eight are the data-viz palette's, the rest were added the same way). */
export const PALETTE_SIZE = 12;

/* What each slot is called, for screen readers and the colour picker. */
export const COLOUR_NAMES = [
  'Blue',
  'Orange',
  'Aqua',
  'Yellow',
  'Pink',
  'Green',
  'Violet',
  'Red',
  'Cyan',
  'Brown',
  'Fuchsia',
  'Lime',
];

/* The default categories' own slots, so everyone's Food is the same colour. Spending has twelve categories and
   twelve slots, so none of them share. Income categories are a separate pool: nothing shows them side by side. */
export const DEFAULT_COLOURS = /** @type {Record<string, number>} */ ({
  food: 1, // orange
  coffee: 9, // brown
  groceries: 5, // green
  transport: 0, // blue
  bills: 3, // yellow
  phone: 8, // cyan
  uni: 6, // violet
  outing: 10, // fuchsia
  shopping: 4, // pink
  health: 7, // red
  gifts: 11, // lime
  other: 2, // aqua
  salary: 5,
  side: 2,
  'gift-in': 4,
  'other-in': 0,
});

/** A number from text, the same on every phone (FNV-1a over its code points, so a multi-part emoji is one input). */
function hash(/** @type {string} */ text) {
  let h = 0x811c9dc5;
  for (const ch of text) {
    h ^= /** @type {number} */ (ch.codePointAt(0));
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

const valid = (/** @type {unknown} */ n) =>
  typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < PALETTE_SIZE;

/**
 * The slot for a new category. It starts at the one its emoji (or its name, with no emoji) points to, then moves
 * on to the next that nobody in the pool has. Once every slot is taken, it shares the least used one.
 * @param {string} seed the emoji, or the name
 * @param {number[]} used the slots the other categories of its kind already have
 * @returns {number}
 */
export function pickColour(seed, used) {
  const start = hash(seed || ' ') % PALETTE_SIZE;
  let best = start;
  let fewest = Infinity;
  for (let k = 0; k < PALETTE_SIZE; k++) {
    const slot = (start + k) % PALETTE_SIZE;
    const n = used.filter((u) => u === slot).length;
    if (n === 0) return slot;
    if (n < fewest) {
      fewest = n;
      best = slot;
    }
  }
  return best;
}

/**
 * Gives every category a colour. One that already has a valid colour keeps it, always (so adding, deleting or
 * reloading never repaints the others); only a missing or broken one is filled in: a default category gets its
 * own slot, any other is picked as in `pickColour`. Running it again changes nothing.
 * @template {{ id: string, name: string, type?: string, icon?: string, color?: number }} C
 * @param {C[]} categories
 * @returns {C[]}
 */
export function withColours(categories) {
  const kind = (/** @type {C} */ c) => (c.type === 'income' ? 'income' : 'expense');
  /** @type {Record<string, number[]>} */
  const used = { expense: [], income: [] };
  for (const c of categories) if (valid(c.color)) used[kind(c)].push(/** @type {number} */ (c.color));
  return categories.map((c) => {
    if (valid(c.color)) return c;
    const pool = used[kind(c)];
    const own = DEFAULT_COLOURS[c.id];
    const color = valid(own) && !pool.includes(own) ? own : pickColour(c.icon || c.name || c.id, pool);
    pool.push(color);
    return { ...c, color };
  });
}
