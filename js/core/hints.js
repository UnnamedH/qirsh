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

/** The hour used until there is enough history to learn from, and the range a learned hour stays within. */
export const DEFAULT_HOUR = 20;
const EARLIEST = 9;
const LATEST = 22;
const LEARN_DAYS = 60;
const DAY_MS = 86400000;

/**
 * The hour (0-23, local) to nudge at: an hour after the time of day by which a person has usually added
 * their entries, so someone who has already logged is left alone. Needs a few entries on a few different days;
 * until then, DEFAULT_HOUR. Only when entries were added counts (`createdAt`), never the date they are for.
 * @param {{ createdAt?: number }[]} tx
 * @param {number} nowMs
 */
export function usualHour(tx, nowMs) {
  const hours = [];
  const days = new Set();
  for (const t of tx) {
    const at = t.createdAt;
    if (typeof at !== 'number' || !isFinite(at) || at > nowMs || nowMs - at > LEARN_DAYS * DAY_MS) continue;
    const d = new Date(at);
    hours.push(d.getHours());
    days.add(ymd(d));
  }
  if (hours.length < 5 || days.size < 3) return DEFAULT_HOUR;
  hours.sort((a, b) => a - b);
  const usuallyBy = hours[Math.ceil(0.75 * hours.length) - 1];
  return Math.min(LATEST, Math.max(EARLIEST, usuallyBy + 1));
}
