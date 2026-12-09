/* Touch gestures that make Frata feel like an app: drag a sheet down to close it, swipe sideways between tabs. */
import { closeSheet } from '../sheets/sheet.js';
import { $ } from '../util.js';
import { dragPage, dragSheet, release, settlePages, settleSheet, stopSlide } from './motion.js';
import { drawView } from './render.js';
import { view } from './ui-state.js';
import { gsap } from '../vendor/gsap.js';

const { clamp, mapRange, pipe } = gsap.utils;

/* The tab bar's order, so a swipe moves to the tab next to the current one. */
export const TABS = ['home', 'history', 'budgets', 'settings'];

/* Swipes starting this close to the screen edge are left to the phone: it's the system Back gesture. */
const EDGE = 24;
/* Movement before a gesture picks a direction, so taps and small wobbles stay taps. */
const SLOP = 10;

let g = null;
/* True while pages finish sliding after a swipe; a new swipe waits until they've settled. */
let busy = false;

/* Fields keep their own touch behaviour (moving the caret, selecting text). */
const isField = (el) => !!el.closest('input, textarea, select, [contenteditable]');

/* Something between the touch and the page that scrolls sideways handles the swipe itself. */
function scrollsSideways(el, stop) {
  for (let n = el; n && n !== stop; n = n.parentElement) {
    const ox = getComputedStyle(n).overflowX;
    if ((ox === 'auto' || ox === 'scroll') && n.scrollWidth > n.clientWidth) return true;
  }
  return false;
}

export function swipeStart(e) {
  g = null;
  if (busy || e.touches.length !== 1) return;
  const t = e.touches[0],
    target = e.target;
  if (!(target instanceof Element) || isField(target)) return;
  const sheet = $('#sheet');
  const base = { x: t.clientX, y: t.clientY, at: Date.now(), dx: 0, dy: 0, mode: null };
  if (!sheet.hidden) {
    // Only a sheet scrolled to its top can be pulled down; otherwise the drag scrolls its content.
    if (sheet.contains(target) && sheet.scrollTop <= 0) g = { ...base, can: 'sheet', el: sheet };
    return;
  }
  if (!target.closest('main')) return;
  if (t.clientX < EDGE || t.clientX > innerWidth - EDGE) return;
  if (scrollsSideways(target, document.body)) return;
  g = { ...base, can: 'tabs', el: $('#v-' + view) };
  // A tab still sliding in from a tap stops where it belongs, so the finger takes it from there.
  stopSlide(g.el);
}

export function swipeMove(e) {
  if (!g) return;
  const t = e.touches[0];
  g.dx = t.clientX - g.x;
  g.dy = t.clientY - g.y;
  if (!g.mode) {
    if (Math.abs(g.dx) < SLOP && Math.abs(g.dy) < SLOP) return;
    if (g.can === 'sheet' && g.dy > 0 && g.dy > Math.abs(g.dx)) g.mode = 'sheet';
    else if (g.can === 'tabs' && Math.abs(g.dx) > Math.abs(g.dy) * 1.5) g.mode = 'tabs';
    else {
      g = null; // a scroll, or a sideways move inside a sheet: leave it to the browser
      return;
    }
    // The finger takes over from anything still moving, such as the sheet rising as it opens.
    stopSlide(g.el);
    // Measured once, when the drag starts: reading layout on every move would slow the drag down.
    if (g.mode === 'sheet') {
      g.h = g.el.offsetHeight;
      // How dim the page behind is for each pixel the sheet comes down: it shows through, but never quite
      // all the way. Built once here, then called on every move.
      g.scrim = pipe(mapRange(0, g.h, 1, 0), clamp(0.2, 1));
    }
  }
  // The gesture is ours now: stop the page scrolling and Chrome's pull-to-refresh.
  if (e.cancelable) e.preventDefault();
  if (g.mode === 'sheet') dragSheet(g.el, Math.max(0, g.dy), g.scrim(g.dy));
  else pageTo(g.dx);
}

/* Tabs move like pages side by side: the tab in the swipe's direction is drawn next to the current
   one, and both follow the finger exactly. Where there is no tab to go to, the page only gives a little. */
function pageTo(dx) {
  const dir = dx < 0 ? 1 : -1,
    next = TABS[TABS.indexOf(view) + dir];
  if (g.next && g.next.id !== 'v-' + next) dropNext(); // the finger changed direction
  if (!next) {
    dragPage(g.el, dx * 0.15);
    return;
  }
  if (!g.next) g.next = showNext(next);
  g.dir = dir;
  dragPage(g.el, dx);
  dragPage(g.next, dir * width() + dx);
}

/* How far a page travels to leave the screen: the whole screen, so it starts and ends out of sight. */
const width = () => innerWidth;

/* Draws the incoming tab and lays it over the current one, lined up with what the screen will show
   once the swipe is done: the new tab opens at its top. */
function showNext(v) {
  const el = $('#v-' + v);
  drawView(v);
  el.hidden = false;
  el.classList.add('paging');
  el.style.top = g.el.offsetTop + scrollY + 'px';
  return el;
}

/* Puts a tab drawn for a swipe away again. */
function hideNext(el) {
  el.hidden = true;
  el.classList.remove('paging');
  release(el);
}

function dropNext() {
  const el = g.next;
  g.next = null;
  if (el) hideNext(el);
}

/** Ends a gesture. `goTab(view)` switches to the tab a swipe finished on. */
export function swipeEnd(goTab) {
  if (!g || !g.mode) {
    g = null;
    return;
  }
  const g2 = g,
    { el, mode, dx, dy, h } = g,
    ms = Math.max(1, Date.now() - g.at);
  g = null;
  if (mode === 'sheet') {
    const settle = () => release(el, $('#scrim'));
    // Far enough, or a quick flick, closes it; otherwise it springs back.
    if (dy > Math.min(140, h * 0.25) || (dy > 40 && dy / ms > 0.6))
      settleSheet(el, h, () => {
        closeSheet(true); // already out of sight
        settle();
      });
    else settleSheet(el, 0, settle);
    return;
  }
  // Past about a third of the screen, or a quick flick, finishes the move; otherwise both pages go back.
  const next = g2.next,
    done = next && (Math.abs(dx) > width() * 0.33 || (Math.abs(dx) > 35 && Math.abs(dx) / ms > 0.4));
  busy = true;
  settlePages(el, done ? -g2.dir * width() : 0, next, done ? 0 : g2.dir * width(), () => {
    busy = false;
    release(el);
    if (next) hideNext(next);
    if (done) goTab(next.id.slice(2));
  });
}
