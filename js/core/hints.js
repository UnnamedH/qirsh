/* Which of a person's usual expenses haven't been added today, for the smart reminder. Pure: today is passed in. */
import { addDays, parseYmd, ymd } from '../util.js';

/** @typedef {import("./types.js").Category} Category */

/** Looked back over this many days, and "usual" means at least this many entries on this many different days. */
export const WINDOW_DAYS = 28;
export const MIN_ENTRIES = 4;
export const MIN_DAYS = 3;

/**
 * The categories someone often spends on that have no entry dated today, most frequent first.
 * @param {{ tx: { type: string, categoryId?: string, date: string, correction?: boolean }[], categories: Category[] }} s
 * @param {string} today yyyy-mm-dd
 * @param {number} [max]
 * @returns {{ name: string, icon: string }[]}
 */
export function usualMissing(s, today, max = 2) {
  const from = ymd(addDays(parseYmd(today), -WINDOW_DAYS));
  /** @type {Map<string, { n: number, days: Set<string> }>} */
  const seen = new Map();
  const doneToday = new Set();
  for (const t of s.tx) {
    if (t.type !== 'expense' || t.correction || !t.categoryId || t.date > today) continue;
    if (t.date === today) doneToday.add(t.categoryId);
    if (t.date < from) continue;
    const c = seen.get(t.categoryId) || { n: 0, days: new Set() };
    c.n++;
    c.days.add(t.date);
    seen.set(t.categoryId, c);
  }
  return [...seen.entries()]
    .filter(([id, c]) => c.n >= MIN_ENTRIES && c.days.size >= MIN_DAYS && !doneToday.has(id))
    .sort((a, b) => b[1].n - a[1].n)
    .map(([id]) => s.categories.find((c) => c.id === id))
    .filter((c) => !!c && c.type !== 'income')
    .slice(0, max)
    .map((c) => ({ name: /** @type {Category} */ (c).name, icon: /** @type {Category} */ (c).icon || '' }));
}
