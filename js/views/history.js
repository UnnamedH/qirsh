/* History view. */
import { ICON } from '../icons.js';
import {
  balances,
  catOf,
  comparePeriod,
  inRange,
  periodTrend,
  range,
  spendByCategory,
  spendEntries,
  sumIn,
} from '../ledger.js';
import { dispCur, entryValueIn, fmt, fmtTotal } from '../money.js';
import { accName } from '../accounts.js';
import { hasPlus } from '../plus.js';
import { state } from '../state.js';
import { rowSub, txAmt, txGlyph, txTitle } from '../ui/format.js';
import { hist } from '../ui/ui-state.js';
import { $, MONTHS, addDays, dayLabel, esc, ymd } from '../util.js';

const monthRange = (m) => ({ start: m, end: new Date(m.getFullYear(), m.getMonth() + 1, 1) });

/** Whether History shows a week instead of a month: one choice for the list, By category and Trends. */
export const byWeek = () => hist.period === 'week';

/** The days History covers now: the week shown, or the month. */
const histRange = () => (byWeek() ? range('week', hist.week) : monthRange(hist.month));

/** The month a week belongs to: today's month if the week holds today, otherwise the month of its middle day. */
function monthOfWeek(day) {
  const r = range('week', day);
  const now = new Date();
  const at = now >= r.start && now < r.end ? now : addDays(r.start, 3);
  return new Date(at.getFullYear(), at.getMonth(), 1);
}

/** The month the monthly report covers: the one shown, or the one the week shown belongs to. */
export const reportMonth = () => (byWeek() ? monthOfWeek(hist.week) : hist.month);

/**
 * Keeps the month and the week pointing at the same time when History switches between them. `wasWeek` is
 * what byWeek() said before the change. This month goes to this week; any other month to its first week.
 */
export function syncHistAnchor(wasWeek) {
  const isWeek = byWeek();
  if (isWeek === wasWeek) return;
  const now = new Date();
  if (isWeek) {
    const inNow = hist.month.getFullYear() === now.getFullYear() && hist.month.getMonth() === now.getMonth();
    hist.week = inNow ? now : hist.month;
  } else hist.month = monthOfWeek(hist.week);
}

const short = (d) => MONTHS[d.getMonth()].slice(0, 3);

/** "9–15 Nov" or "30 Nov – 6 Dec", with the year when `year` is set. */
function weekLabel(start, year) {
  const end = addDays(start, 6);
  const a = start.getDate() + (start.getMonth() === end.getMonth() ? '' : ' ' + short(start));
  return a + '–' + end.getDate() + ' ' + short(end) + (year ? ' ' + end.getFullYear() : '');
}

/** Entries for the month or week, filter and search shown in History, newest first. */
export function historyTxs() {
  const r = histRange();
  const q = hist.q.trim().toLowerCase();
  let txs = state.tx.filter((t) => inRange(t, r) && histMatch(t));
  if (q)
    txs = txs.filter(
      (t) =>
        (t.note || '').toLowerCase().includes(q) ||
        txTitle(t).toLowerCase().includes(q) ||
        (String(t.amount) + ' ' + (t.amount2 || '')).includes(q),
    );
  return txs.sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
}

export function renderHistory() {
  const m = hist.month;
  const weekly = byWeek();
  const r = histRange();
  const txs = historyTxs();
  const acc = hist.account;
  const spent = sumIn(r, 'expense', null, dispCur(), acc),
    inc = sumIn(r, 'income', null, dispCur(), acc);
  let h = acc ? accountHead(acc) : '';
  const unit = weekly ? 'week' : 'month';
  const dateText = weekly
    ? weekLabel(r.start, r.start.getFullYear() !== new Date().getFullYear() || null)
    : MONTHS[m.getMonth()] + ' ' + m.getFullYear();
  // The date row: the arrows and the date, and the Month/Week choice by them (it covers all three tabs). The
  // buttons say M and W to leave the date room on a narrow phone; their names are the whole words.
  h +=
    '<div class="month-switch"><button class="icon-btn" data-act="month" data-v="-1" aria-label="Previous ' +
    unit +
    '">' +
    ICON.left +
    '</button><strong' +
    // A long date (a week with the year on it) is set smaller, to stay on one line beside the choice.
    (dateText.length > 14 ? ' class="long"' : '') +
    '>' +
    esc(dateText) +
    '</strong><button class="icon-btn" data-act="month" data-v="1" aria-label="Next ' +
    unit +
    '">' +
    ICON.right +
    '</button><div class="seg period" role="group" aria-label="Show by">' +
    [
      ['month', 'M', 'Month'],
      ['week', 'W', 'Week'],
    ]
      .map(
        ([k, l, name]) =>
          '<button data-act="hperiod" data-v="' +
          k +
          '" aria-pressed="' +
          ((k === 'week') === weekly) +
          '" aria-label="' +
          name +
          '">' +
          l +
          '</button>',
      )
      .join('') +
    '</div></div>';
  h +=
    '<div class="stats"><div class="stat"><span class="label">Spent</span><span class="amt">' +
    fmtTotal(spent) +
    '</span></div><div class="stat"><span class="label">Earned</span><span class="amt in">' +
    fmtTotal(inc) +
    '</span></div><div class="stat"><span class="label">Entries</span><span class="amt">' +
    txs.length +
    '</span></div></div>';
  h +=
    '<div class="seg wide" role="tablist" aria-label="Show">' +
    [
      ['list', 'List'],
      ['chart', 'By category'],
      ['trends', 'Trends'],
    ]
      .map(
        ([k, l]) =>
          '<button data-act="hmode" data-v="' +
          k +
          '" aria-pressed="' +
          (hist.mode === k) +
          '">' +
          l +
          '</button>',
      )
      .join('') +
    '</div>';
  if (hist.mode === 'chart') {
    h += hasPlus()
      ? spendingChart(r, acc, unit)
      : plusTeaser('Spending by category', 'See where this month’s money went, as a chart.');
    $('#v-history').innerHTML = h;
    return;
  }
  if (hist.mode === 'trends') {
    h += hasPlus()
      ? trendsView(weekly ? hist.week : m, acc, unit)
      : plusTeaser(
          'Trends',
          'See how your spending moves from month to month or week to week, and what changed since the last one.',
        );
    $('#v-history').innerHTML = h;
    return;
  }
  // One chip for the filter keeps the list clear; the All / Out / In / Moves choices open under it.
  const filters = [
    ['all', 'All'],
    ['expense', 'Out'],
    ['income', 'In'],
    ['transfer', 'Moves'],
  ];
  const filterLabel = (filters.find(([k]) => k === hist.filter) || filters[0])[1];
  h +=
    '<div class="filters"><button class="chip filter-chip" data-act="hfilterToggle" aria-expanded="' +
    hist.filterOpen +
    '" aria-controls="hfilters">' +
    esc(filterLabel) +
    (hist.filterOpen ? ICON.up : ICON.down) +
    '</button>' +
    '<input class="input search" id="hq" type="search" autocomplete="off" placeholder="Search notes…" value="' +
    esc(hist.q) +
    '" aria-label="Search notes"></div>' +
    '<div class="seg filter-seg" id="hfilters" role="group" aria-label="Filter entries"' +
    (hist.filterOpen ? '' : ' hidden') +
    '>' +
    filters
      .map(
        ([k, l]) =>
          '<button data-act="hfilter" data-v="' +
          k +
          '" aria-pressed="' +
          (hist.filter === k) +
          '">' +
          l +
          '</button>',
      )
      .join('') +
    '</div>';
  h += '<div id="histList">' + historyList(txs) + '</div>';
  // The monthly report covers every account, so it's offered only on the full History, after the list.
  if (!acc)
    h +=
      '<div class="btn-row"><button class="btn sm" data-act="reportXlsx">Monthly report (Excel)</button>' +
      '<button class="btn sm ghost" data-act="reportCsv">Entries (CSV)</button></div>';
  $('#v-history').innerHTML = h;
}

/* An account's page: its balance now, and the one action that belongs to the account itself. */
function accountHead(id) {
  const b = balances()[id] || { USD: 0, LBP: 0 };
  return (
    '<div class="acct-head"><button class="icon-btn" data-act="accAll" aria-label="Back to Home">' +
    ICON.left +
    '</button><div class="acct-name"><h2>' +
    esc(accName(id)) +
    '</h2><p class="num priv">' +
    fmt(b.USD, 'USD') +
    (Math.abs(b.LBP) > 0 ? ' · ' + fmt(b.LBP, 'LBP') : '') +
    '</p></div><button class="btn sm" data-act="newAdjust" data-v="' +
    esc(id) +
    '">Correct balance</button></div>'
  );
}

/* Money moved in or out of an account, or spent or earned in it. An exchange stays in one account. */
const inAccount = (t, id) =>
  t.type === 'transfer' ? t.from === id || t.to === id : (t.account || 'wallet') === id;

/* Paying for others, paybacks and balance-only corrections are not spending or income, so they sit
   under Moves. */
const histMatch = (t) =>
  (!hist.account || inAccount(t, hist.account)) &&
  (hist.filter === 'all' ||
    t.type === hist.filter ||
    (hist.filter === 'transfer' && (t.type === 'advance' || t.type === 'repay' || t.type === 'adjust')));

export function historyList(txs) {
  if (!txs.length)
    return (
      '<div class="list"><p class="empty">Nothing here for ' +
      (hist.account ? esc(accName(hist.account)) + ' ' : '') +
      'this ' +
      (byWeek() ? 'week' : 'month') +
      '.</p></div>'
    );
  let h = '',
    cur = null,
    group = [];
  const flush = () => {
    if (!group.length) return;
    let out = 0;
    group.forEach((t) => {
      if (t.type === 'expense') out += entryValueIn(t, dispCur());
    });
    h +=
      '<div class="day-head"><span>' +
      dayLabel(cur) +
      '</span><span class="num">' +
      (out ? fmtTotal(out) : '') +
      '</span></div><div class="list">' +
      group
        .map(
          (t) =>
            '<button class="row" data-act="editTx" data-id="' +
            esc(t.id) +
            '">' +
            txGlyph(t) +
            '<span class="row-main"><span class="row-title">' +
            esc(t.note || txTitle(t)) +
            '</span><span class="row-sub">' +
            esc(rowSub(t)) +
            '</span></span>' +
            txAmt(t) +
            '</button>',
        )
        .join('') +
      '</div>';
    group = [];
  };
  txs.forEach((t) => {
    if (t.date !== cur) {
      flush();
      cur = t.date;
    }
    group.push(t);
  });
  flush();
  return h;
}

/* In place of the chart while Plus is locked: what it would show, and the way in. */
const plusTeaser = (title, text) =>
  '<div class="card plus-teaser"><h3>' +
  title +
  '</h3><p class="note">' +
  text +
  ' It’s part of Frata Plus.</p>' +
  '<div class="btn-row"><button class="btn primary" data-act="plusOpen">Get Frata Plus</button></div></div>';

/* The category colour's slot, as a style that sets the colour variable the chart's CSS reads. */
const slotStyle = (id) => {
  const c = id && catOf(id);
  return c && Number.isInteger(c.color) ? ' style="--c:var(--cat-' + c.color + ')"' : '';
};

/* Tapping a slice (or its row in the legend) selects the uncategorised slice by this id. */
const NONE = '~';
const idOf = (x) => (x.id == null ? NONE : x.id);
const realId = (id) => (id === NONE ? null : id);

/* The period's spending as a ring split by category, biggest first, with a legend. Every category has its own
   colour, the same in every month and week (js/core/colors.js). Tap a slice or its legend row to pick it: it
   stands out, the middle says its share, and below the chart are the entries it adds up. Each slice is a circle
   drawn as a dash of its share of the ring (a circle of circumference 100), like the budget rings. */
function spendingChart(r, acc, unit) {
  const cur = dispCur();
  const parts = spendByCategory(r, cur, acc);
  const pick = hist.pie;
  if (!parts.length && pick == null)
    return '<div class="list"><p class="empty">No spending this ' + unit + '.</p></div>';
  const total = parts.reduce((s, x) => s + x.total, 0);
  const label = (id) => {
    if (id === NONE) return 'Uncategorised';
    const c = catOf(id);
    return c ? (c.icon ? c.icon + ' ' : '') + c.name : 'Uncategorised';
  };
  // The chosen slice is drawn last, so it sits on top of its neighbours.
  const order = parts.filter((x) => idOf(x) !== pick).concat(parts.filter((x) => idOf(x) === pick));
  let at = 0;
  const offsets = new Map();
  parts.forEach((x) => {
    offsets.set(idOf(x), at);
    at += (x.total / total) * 100;
  });
  const slices = order
    .map((x) => {
      const share = (x.total / total) * 100;
      // A small gap between slices, so neighbours never run together.
      const dash = parts.length > 1 ? Math.max(share - 0.6, 0.2) : share;
      return (
        '<circle data-act="pieSel" data-id="' +
        esc(idOf(x)) +
        '"' +
        (idOf(x) === pick ? ' class="sel"' : '') +
        slotStyle(realId(idOf(x))) +
        ' cx="21" cy="21" r="15.9155" stroke-dasharray="' +
        dash.toFixed(3) +
        ' ' +
        (100 - dash).toFixed(3) +
        '" stroke-dashoffset="' +
        (25 - offsets.get(idOf(x))).toFixed(3) +
        '"/>'
      );
    })
    .join('');
  const chosen = pick != null ? parts.find((x) => idOf(x) === pick) : null;
  const middle =
    pick != null
      ? '<span class="label pie-pick-name">' +
        esc(label(pick)) +
        '</span><strong class="pct">' +
        (chosen && total ? Math.round((chosen.total / total) * 100) : 0) +
        '%</strong><span class="amt priv">' +
        fmtTotal(chosen ? chosen.total : 0) +
        '</span>'
      : '<span class="label">Spent</span><strong class="amt priv">' + fmtTotal(total) + '</strong>';
  let h =
    '<div class="card pie-card"><div class="pie' +
    (pick != null ? ' has-sel' : '') +
    '"><svg viewBox="0 0 42 42" role="img" aria-label="Spending by category">' +
    slices +
    '</svg><div class="pie-total" aria-live="polite">' +
    middle +
    '</div></div><div class="pie-legend">' +
    parts
      .map(
        (x) =>
          '<button class="pie-row" data-act="pieSel" data-id="' +
          esc(idOf(x)) +
          '" aria-pressed="' +
          (idOf(x) === pick) +
          '"><i class="pie-dot"' +
          slotStyle(realId(idOf(x))) +
          '></i><span class="pie-name">' +
          esc(label(idOf(x))) +
          '</span><span class="amt priv">' +
          fmtTotal(x.total) +
          '</span><span class="pie-pct">' +
          Math.round((x.total / total) * 100) +
          '%</span></button>',
      )
      .join('') +
    '</div></div>';
  if (pick != null) {
    const txs = spendEntries(r, realId(pick), acc);
    h +=
      '<div class="sec"><h3 class="terms-h">' +
      esc(label(pick)) +
      ' · ' +
      txs.length +
      (txs.length === 1 ? ' entry' : ' entries') +
      '</h3>' +
      (txs.length
        ? historyList(txs)
        : '<div class="list"><p class="empty">No ' +
          esc(pick === NONE ? 'uncategorised' : (catOf(pick) || { name: 'uncategorised' }).name) +
          ' spending this ' +
          unit +
          '.</p></div>') +
      '</div>';
  }
  return h;
}

const catLabel = (id) => {
  const c = id && catOf(id);
  return c ? (c.icon ? c.icon + ' ' : '') + c.name : 'Uncategorised';
};

/* The entries behind the bar picked in Trends, under the chart: the month's or week's spending, or just the one
   category's when one is chosen. "Open in list" goes on to the full list, with its search and filters. */
function pickedEntries(x, weekly, cat, acc, unit) {
  const r = weekly ? range('week', x.start) : monthRange(x.start);
  const txs = spendEntries(r, cat || undefined, acc);
  const when = weekly ? weekLabel(x.start, true) : MONTHS[x.start.getMonth()] + ' ' + x.start.getFullYear();
  const c = cat && catOf(cat);
  return (
    '<div class="sec" id="trendEntries"><div class="sec-head"><h3 class="terms-h">' +
    (c ? esc((c.icon ? c.icon + ' ' : '') + c.name) + ', ' : '') +
    esc(when) +
    ' · ' +
    txs.length +
    (txs.length === 1 ? ' entry' : ' entries') +
    '</h3><button class="link" data-act="trendList" data-v="' +
    ymd(x.start) +
    '">Open in list</button></div>' +
    (txs.length
      ? historyList(txs)
      : '<div class="list"><p class="empty">Nothing spent this ' + unit + '.</p></div>') +
    '</div>'
  );
}

/* Spending month by month (or week by week), ending with the one shown: bars, then the numbers as text (the
   bars are only a picture), how this one compares with the one before, and the categories that moved most.
   The one still going on is drawn lighter and marked "so far", and is left out of the average. */
function trendsView(m, acc, unit) {
  const cur = dispCur();
  const weekly = unit === 'week';
  const span = hist.span === 12 ? 12 : 6;
  const cat = hist.cat && catOf(hist.cat) ? hist.cat : null;
  const { months, average } = periodTrend(m, span, cur, { catId: cat, account: acc, period: unit });
  const cmp = comparePeriod(m, cur, { catId: cat, account: acc, period: unit });
  const max = Math.max(...months.map((x) => x.spent));
  const spendCats = state.categories.filter((c) => c.type !== 'income');
  // A week's bar is named by its first day: its full dates are in the list below.
  const bar = (d) => (weekly ? String(d.getDate()) : short(d));
  const tail = (d) => (d.getFullYear() !== m.getFullYear() ? ' ' + d.getFullYear() : '');
  let h =
    '<div class="card trends"><div class="trend-head"><div class="seg" role="group" aria-label="' +
    (weekly ? 'Weeks' : 'Months') +
    ' shown">' +
    [6, 12]
      .map(
        (n) =>
          '<button data-act="tspan" data-v="' +
          n +
          '" aria-pressed="' +
          (span === n) +
          '">' +
          n +
          (weekly ? ' weeks' : ' months') +
          '</button>',
      )
      .join('') +
    '</div><select class="input" id="tcat" aria-label="Category"><option value="">All spending</option>' +
    spendCats
      .map(
        (c) =>
          '<option value="' +
          esc(c.id) +
          '"' +
          (c.id === cat ? ' selected' : '') +
          '>' +
          (c.icon ? esc(c.icon) + ' ' : '') +
          esc(c.name) +
          '</option>',
      )
      .join('') +
    '</select></div>';
  if (!(max > 0)) return h + '<p class="empty">Nothing spent in these ' + unit + 's.</p></div>';
  // The bar picked, if it is still one of those shown: its entries are listed under the chart.
  const picked = months.find((x) => x.spent > 0 && ymd(x.start) === hist.trendSel) || null;
  h +=
    '<div class="trend-bars' +
    (picked ? ' has-sel' : '') +
    '" aria-hidden="true">' +
    months
      .map(
        (x) =>
          '<div class="trend-col' +
          (x.partial ? ' partial' : '') +
          (x.empty ? ' none' : '') +
          (x === picked ? ' sel' : '') +
          // A bar with something in it can be picked. It isn't a button: the bars are only a picture, and the
          // rows below are the keyboard and screen reader way to the same thing.
          (x.spent > 0 ? ' open" data-act="trendSel" data-v="' + ymd(x.start) : '') +
          // The bar's height is a share of the slot above the label, so the tallest bar can really reach the top.
          '"><div class="trend-slot"><div class="trend-bar" style="height:' +
          Math.max(x.spent > 0 ? 3 : 0, +((x.spent / max) * 100).toFixed(1)) +
          '%"></div></div><span>' +
          bar(x.start) +
          '</span></div>',
      )
      .join('') +
    '</div>' +
    '<p class="note trend-hint">Tap a ' +
    unit +
    ' to see its ' +
    (cat ? esc(catOf(cat).name) + ' ' : '') +
    'entries here.</p>';
  h += '<div class="trend-facts">';
  if (average != null)
    h +=
      '<div><span class="label">Average a ' +
      unit +
      '</span><span class="amt priv">' +
      fmtTotal(average) +
      '</span></div>';
  const diff = cmp.now - cmp.before;
  const name = (d) => MONTHS[d.getMonth()];
  const prev = weekly ? addDays(range('week', m).start, -7) : new Date(m.getFullYear(), m.getMonth() - 1, 1);
  h +=
    '<div><span class="label">' +
    (cmp.partial ? 'So far this ' + unit : weekly ? weekLabel(range('week', m).start) : name(m)) +
    '</span><span class="amt priv">' +
    fmtTotal(cmp.now) +
    '</span><span class="trend-diff priv ' +
    (diff > 0.005 ? 'up' : diff < -0.005 ? 'down' : '') +
    '">' +
    (Math.abs(diff) <= 0.005
      ? 'same as '
      : fmtTotal(Math.abs(diff)) + (diff > 0 ? ' more than ' : ' less than ')) +
    (cmp.partial ? 'the same days of ' : '') +
    (cmp.partial && weekly ? 'last week' : weekly ? weekLabel(prev) : name(prev)) +
    '</span></div></div>';
  h += '</div>';
  if (picked) h += pickedEntries(picked, weekly, cat, acc, unit);
  // The numbers as text, newest first. Months before the first entry are left out.
  h +=
    '<div class="list trend-list">' +
    months
      .filter((x) => !x.empty)
      .reverse()
      .map(
        (x) =>
          (x.spent > 0
            ? '<button class="row" data-act="trendSel" data-v="' +
              ymd(x.start) +
              '" aria-pressed="' +
              (x === picked) +
              '">'
            : '<div class="row">') +
          '<span class="row-main"><span class="row-title">' +
          (weekly ? weekLabel(x.start) : short(x.start)) +
          tail(weekly ? addDays(x.start, 6) : x.start) +
          (x.partial ? ' <span class="muted">(so far)</span>' : '') +
          '</span></span><span class="amt priv">' +
          fmtTotal(x.spent) +
          '</span>' +
          // Months with no income leave the spot empty, so the column of what was earned stays readable.
          (x.earned == null
            ? ''
            : '<span class="amt in priv">' + (x.earned > 0 ? '+' + fmtTotal(x.earned) : '') + '</span>') +
          (x.spent > 0 ? '</button>' : '</div>'),
      )
      .join('') +
    '</div>';
  if (!cat && cmp.changes.length)
    h +=
      '<div class="sec"><h3 class="terms-h">Biggest changes' +
      (cmp.partial ? ' so far' : '') +
      '</h3><div class="list">' +
      cmp.changes
        .map((c) => {
          const d = c.now - c.before;
          return (
            '<div class="row"><span class="row-main"><span class="row-title">' +
            esc(catLabel(c.id)) +
            '</span><span class="row-sub priv">' +
            fmtTotal(c.before) +
            ' → ' +
            fmtTotal(c.now) +
            '</span></span><span class="amt priv trend-diff ' +
            (d > 0 ? 'up' : 'down') +
            '">' +
            (d > 0 ? '+' : '−') +
            fmtTotal(Math.abs(d)) +
            '</span></div>'
          );
        })
        .join('') +
      '</div></div>';
  return h;
}
