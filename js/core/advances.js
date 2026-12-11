/* Money paid on someone else's behalf ("advances") and their paybacks. Pure: the state is passed in. */
import { fmt, fromUSD, payVec, priceCurrency, toUSD } from './money.js';

/* An 'advance' is money paid on someone else's behalf: it leaves the wallet but is not spending. Paybacks ('repay',
   linked by advanceId) bring money back without being income. Closing an advance counts only the part never
   returned as spending, in the chosen category, on the day it was closed. */
/**
 * @param {import("./types.js").CoreState} s
 * @param {string} id
 */
export const paybacksOf = (s, id) =>
  s.tx
    .filter((t) => t.type === 'repay' && t.advanceId === id)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0));

/**
 * @param {import("./types.js").CoreState} s
 * @param {import("./types.js").Tx} r
 */
export const advanceOf = (s, r) => s.tx.find((t) => t.id === r.advanceId && t.type === 'advance');

/* Amounts are compared in the advance's own currency: its price currency when it was typed price first,
   otherwise the one it was paid in. An amount in the other currency is converted at the rate stored on its
   entry when it was saved, so changing the app's rate later does not change how much is still owed. Change
   back on an advance is taken off, so what is owed is what it actually cost. */
/** @typedef {Pick<import("./types.js").Tx, "amount" | "currency" | "rate" | "amount2" | "back">} Paid */
/**
 * @param {import("./types.js").CoreState} s
 * @param {Paid & { type?: string }} t
 * @param {string} cur
 */
function inCurrency(s, t, cur) {
  const v = payVec(t),
    k = t.type === 'advance' && t.back ? t.back : { USD: 0, LBP: 0 },
    USD = v.USD - k.USD,
    LBP = v.LBP - k.LBP,
    rate = Number(t.rate) > 0 ? Number(t.rate) : s.rate;
  return cur === 'USD' ? USD + LBP / rate : LBP + USD * rate;
}

/**
 * The currency an advance is owed in.
 * @param {import("./types.js").Tx} a
 */
export const owedCurrency = (a) => priceCurrency(a);

/**
 * What an advance cost, how much came back and how much is left, each as USD at today's rate.
 * @param {import("./types.js").CoreState} s
 * @param {import("./types.js").Tx} a
 */
export function owed(s, a) {
  const cur = owedCurrency(a),
    cost = inCurrency(s, a, cur),
    back = paybacksOf(s, a.id).reduce((n, r) => n + inCurrency(s, r, cur), 0),
    left = Math.max(0, cost - back),
    // Less than a cent, or less than 500 LL, counts as fully paid back.
    paid = left < (cur === 'USD' ? 0.005 : 500);
  return {
    cost: toUSD(cost, cur, s.rate),
    back: toUSD(back, cur, s.rate),
    left: paid ? 0 : toUSD(left, cur, s.rate),
    settled: paid || !!a.closed,
  };
}

/**
 * What was never paid back, in `cur` at the advance's own rate: the part kept as spending once closed.
 * @param {import("./types.js").CoreState} s
 * @param {import("./types.js").Tx} a
 * @param {string} cur
 * @returns {number}
 */
export function leftIn(s, a, cur) {
  const c = owedCurrency(a);
  const back = paybacksOf(s, a.id).reduce((n, r) => n + inCurrency(s, r, c), 0);
  const left = Math.max(0, inCurrency(s, a, c) - back);
  if (left < (c === 'USD' ? 0.005 : 500)) return 0;
  return inCurrency(s, { amount: left, currency: c, rate: a.rate }, cur);
}

/**
 * @param {import("./types.js").CoreState} s
 * @param {import("./types.js").Tx} a
 * @param {number} usd
 */
export const fmtAdv = (s, a, usd) =>
  fmt(fromUSD(usd, owedCurrency(a), s.rate), owedCurrency(a), { round: true });

/* The same person can be typed a little differently from one entry to the next ("Rami", "rami "), so names are
   matched without case or extra spaces. Entries with no name are grouped as "Someone". */
/** @param {string | undefined} who */
export const personKey = (who) => (who || '').trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Advances not yet paid back, grouped by the person who owes them. Each group has the name as last typed, its entries
 * (newest first), the total still owed as USD at today's rate, and the currency they are all owed in (null when they
 * differ). Groups are ordered by their newest entry.
 * @param {import("./types.js").CoreState} s
 */
export function owedByPerson(s) {
  /** @type {Map<string, { key: string, name: string, items: { t: import("./types.js").Tx, o: ReturnType<typeof owed> }[], left: number, cur: string | null }>} */
  const groups = new Map();
  s.tx
    .filter((t) => t.type === 'advance')
    .map((t) => ({ t, o: owed(s, t) }))
    .filter((x) => !x.o.settled)
    .sort((a, c) => c.t.date.localeCompare(a.t.date) || (c.t.createdAt || 0) - (a.t.createdAt || 0))
    .forEach((x) => {
      const key = personKey(x.t.who);
      let g = groups.get(key);
      if (!g) {
        g = {
          key,
          name: (x.t.who || '').trim().replace(/\s+/g, ' '),
          items: [],
          left: 0,
          cur: owedCurrency(x.t),
        };
        groups.set(key, g);
      }
      g.items.push(x);
      g.left += x.o.left;
      if (g.cur !== owedCurrency(x.t)) g.cur = null;
    });
  return [...groups.values()];
}
