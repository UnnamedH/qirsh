/* Spending month by month or week by week, and this period against the one before. Pure: the state and today's date are passed in. */
import { addDays, parseYmd, startOfDay } from '../util.js';
import { range, spendByCategory, sumIn } from './ledger.js';

/** @typedef {{ start: Date, spent: number, earned: number | null, partial: boolean, empty: boolean }} TrendMonth */

/** @typedef {'month' | 'week'} Period */

/**
 * The first day of the month or week `d` is in. A week starts on the day chosen in Settings.
 * @param {import("./types.js").CoreState} state
 * @param {Period} period
 * @param {Date} d
 */
const periodStart = (state, period, d) => range(period, d, state.settings.weekStart).start;

/** The period `n` steps from the one starting at `start` (negative for earlier ones). */
const shift = (/** @type {Period} */ period, /** @type {Date} */ start, /** @type {number} */ n) =>
  period === 'week' ? addDays(start, 7 * n) : new Date(start.getFullYear(), start.getMonth() + n, 1);

/** The end of the period starting at `start`. */
const endOf = (/** @type {Period} */ period, /** @type {Date} */ start) => shift(period, start, 1);

/**
 * `n` months (or weeks) ending with the one `endMonth` falls in, oldest first, in `cur`. Each entry counts
 * at its own rate, so a past period never moves when the app's rate does. The one `today` is in is still
 * going on, so it's marked `partial`; those before the first entry, and after today's, are `empty`. The
 * average leaves both out, so neither a half-finished period nor one before Frata was used drags it down.
 * @param {import("./types.js").CoreState} state
 * @param {Date} endMonth any day in the last period shown
 * @param {number} n
 * @param {string} cur
 * @param {Date} today
 * @param {{ catId?: string | null, account?: string | null, period?: Period }} [opts] one category, and/or one account; months unless `period` is 'week'
 * @returns {{ months: TrendMonth[], average: number | null }}
 */
export function periodTrend(state, endMonth, n, cur, today, opts = {}) {
  const period = opts.period === 'week' ? 'week' : 'month';
  const now = periodStart(state, period, today).getTime();
  let first = Infinity;
  for (const t of state.tx) {
    const d = parseYmd(t.date).getTime();
    if (d < first) first = d;
  }
  const firstAt = isFinite(first) ? periodStart(state, period, new Date(first)).getTime() : Infinity;
  const last = periodStart(state, period, endMonth);
  /** @type {TrendMonth[]} */
  const months = [];
  for (let i = 0; i < n; i++) {
    const start = shift(period, last, -(n - 1 - i));
    const r = { start, end: endOf(period, start) };
    const at = start.getTime();
    months.push({
      start,
      spent: sumIn(state, r, 'expense', opts.catId || null, cur, opts.account || undefined),
      // Income has its own categories, so it says nothing about one spending category.
      earned: opts.catId ? null : sumIn(state, r, 'income', null, cur, opts.account || undefined),
      partial: at === now,
      empty: at < firstAt || at > now,
    });
  }
  const full = months.filter((m) => !m.partial && !m.empty);
  return { months, average: full.length ? full.reduce((s, m) => s + m.spent, 0) / full.length : null };
}

/** Month by month: see `periodTrend`. */
export const monthlyTrend = (
  /** @type {import("./types.js").CoreState} */ state,
  /** @type {Date} */ endMonth,
  /** @type {number} */ n,
  /** @type {string} */ cur,
  /** @type {Date} */ today,
  /** @type {{ catId?: string | null, account?: string | null }} */ opts = {},
) => periodTrend(state, endMonth, n, cur, today, opts);

/**
 * The month or week shown against the one before it. For the one still going on, that's the days so far
 * against the same days of the one before, so half a period isn't set beside a whole one. `changes` are
 * the categories that moved most, biggest move first.
 * @param {import("./types.js").CoreState} state
 * @param {Date} month any day in the period shown
 * @param {Date} today
 * @param {string} cur
 * @param {{ account?: string | null, catId?: string | null, period?: Period }} [opts] one account and/or one category (then there are no `changes`)
 * @returns {{ partial: boolean, day: number, now: number, before: number, changes: { id: string | null, now: number, before: number }[] }}
 */
export function comparePeriod(state, month, today, cur, opts = {}) {
  const period = opts.period === 'week' ? 'week' : 'month';
  const acc = opts.account || undefined;
  const start = periodStart(state, period, month);
  const partial = periodStart(state, period, today).getTime() === start.getTime();
  const todayStart = startOfDay(today);
  // Days of the period so far, counted by calendar date so a clock change never makes a day 23 or 25 hours.
  const day = !partial
    ? 0
    : period === 'week'
      ? Math.round((todayStart.getTime() - start.getTime()) / 86400000) + 1
      : todayStart.getDate();
  const prev = shift(period, start, -1);
  const nowR = partial ? { start, end: addDays(todayStart, 1) } : { start, end: endOf(period, start) };
  const beforeR = {
    start: prev,
    // The same days of the one before, though never into this one when that was shorter (a short month).
    end: !partial
      ? start
      : period === 'week'
        ? addDays(prev, day)
        : new Date(
            Math.min(new Date(prev.getFullYear(), prev.getMonth(), day + 1).getTime(), start.getTime()),
          ),
  };
  const catId = opts.catId || null;
  const now = sumIn(state, nowR, 'expense', catId, cur, acc);
  const before = sumIn(state, beforeR, 'expense', catId, cur, acc);
  /** @type {Map<string | null, { id: string | null, now: number, before: number }>} */
  const by = new Map();
  if (!catId) {
    for (const x of spendByCategory(state, nowR, cur, acc))
      by.set(x.id, { id: x.id, now: x.total, before: 0 });
    for (const x of spendByCategory(state, beforeR, cur, acc)) {
      const e = by.get(x.id) || { id: x.id, now: 0, before: 0 };
      e.before = x.total;
      by.set(x.id, e);
    }
  }
  const changes = [...by.values()]
    .filter((c) => Math.abs(c.now - c.before) > 0.005)
    .sort((a, b) => Math.abs(b.now - b.before) - Math.abs(a.now - a.before))
    .slice(0, 4);
  return { partial, day, now, before, changes };
}

/** The month against the one before: see `comparePeriod`. */
export const compareMonth = (
  /** @type {import("./types.js").CoreState} */ state,
  /** @type {Date} */ month,
  /** @type {Date} */ today,
  /** @type {string} */ cur,
  /** @type {{ account?: string | null, catId?: string | null }} */ opts = {},
) => comparePeriod(state, month, today, cur, opts);
