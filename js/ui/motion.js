/* Every animation in the app, made with GSAP: slides between tabs and periods, sheets, presses and chevrons. */
import { gsap } from '../vendor/gsap.js';

// 1. Setup, once for the app: one feel for every tween unless it says otherwise.
gsap.defaults({ duration: 0.2, ease: 'power3.out' });

/* Kept current by gsap.matchMedia(), so turning on reduced motion in the phone's settings takes effect at once.
   One of the two always matches, so the handler runs again whenever the setting changes. */
let reduce = false;
gsap
  .matchMedia()
  .add(
    { reduce: '(prefers-reduced-motion: reduce)', full: '(prefers-reduced-motion: no-preference)' },
    (ctx) => {
      reduce = ctx.conditions.reduce;
    },
  );
export const reducedMotion = () => reduce;

/* What a finished tween hands back to the stylesheet, so CSS (the sheet's centring, :active) is in charge again. */
const CLEAR = 'transform,opacity,visibility';

// 2. Single tweens: transform aliases and autoAlpha only, so the phone's compositor does the work.

/**
 * Slides elements in from one side: `dir` 1 is forward (they come from the right), -1 back. A new slide, or a
 * swipe, takes over from one still running (overwrite), so a quick run of taps never queues up.
 */
export function slideIn(els, dir) {
  const targets = els.filter(Boolean);
  if (reduce || !targets.length) return;
  gsap.fromTo(
    targets,
    // Opacity, not autoAlpha: content sliding in stays visible to screen readers and tappable from the first frame.
    { x: 28 * dir, opacity: 0 },
    { x: 0, opacity: 1, overwrite: true, clearProps: CLEAR },
  );
}

/* Ends any animation on an element at once, leaving it where the stylesheet puts it. */
export function stopSlide(el) {
  if (!el) return;
  gsap.killTweensOf(el);
  gsap.set(el, { clearProps: CLEAR });
}

/**
 * A tap that redraws the page (Add again, a tab, a filter) replaces the button before the finger has lifted,
 * so its pressed look would vanish at once. The button drawn in its place fades back in from pressed instead.
 * Nothing moves, so it plays with reduced motion too.
 */
export function echoPress(el) {
  const sel = ['act', 'v', 'id', 'key']
    .filter((k) => el.dataset[k] !== undefined)
    .map((k) => '[data-' + k + '="' + CSS.escape(el.dataset[k]) + '"]')
    .join('');
  requestAnimationFrame(() => {
    if (el.isConnected) return; // still there: its own :active look covered it
    const twin = document.querySelector(sel);
    if (twin)
      gsap.fromTo(
        twin,
        { autoAlpha: 0.6 },
        { autoAlpha: 1, duration: 0.25, ease: 'power1.out', clearProps: 'opacity,visibility' },
      );
  });
}

/* A fold's chevron turns to its new side after a tap redraws it (the stylesheet holds the end angle). */
export function turnChevron(svg) {
  if (reduce || !svg) return;
  const open = svg.parentElement.getAttribute('aria-expanded') === 'true';
  gsap.fromTo(
    svg,
    { rotation: open ? 0 : 90 },
    { rotation: open ? 90 : 0, duration: 0.15, ease: 'power2.out', clearProps: 'transform' },
  );
}

/* The sheet rises into place as it opens. The stylesheet centres it with translateX(-50%); xPercent does the
   same while the tween runs, so the two agree. */
export function sheetIn(sheet) {
  if (reduce) return;
  gsap.fromTo(
    sheet,
    { x: 0, xPercent: -50, y: 24, autoAlpha: 0.6 },
    { y: 0, autoAlpha: 1, duration: 0.18, ease: 'power2.out', clearProps: CLEAR },
  );
}

/* Places a dragged sheet `y` pixels below its spot, while the finger is on it. */
export function dragSheet(sheet, y, scrimOpacity) {
  gsap.set(sheet, { x: 0, xPercent: -50, y });
  gsap.set('#scrim', { opacity: scrimOpacity });
}

/* Places a page `x` pixels from its spot, while a finger swipes between tabs. */
export function dragPage(el, x) {
  gsap.set(el, { x });
}

/* Puts dragged elements back under the stylesheet's control. */
export function release(...els) {
  els.forEach((el) => el && gsap.set(el, { clearProps: 'all' }));
}

// 3. Timelines, for things that move together or one after another.

/**
 * A sheet let go after a drag: down and away (`to` is its height) or back to its spot (0), the dimmed page
 * behind following it. `done` runs when it has arrived.
 */
export function settleSheet(sheet, to, done) {
  if (reduce) return done();
  const tl = gsap.timeline({ defaults: { duration: 0.16 }, onComplete: done });
  tl.to(sheet, { y: to, ease: to ? 'power2.in' : 'power2.out' }).to(
    '#scrim',
    { opacity: to ? 0 : 1, ease: 'none' },
    '<',
  );
}

/* Two pages let go after a sideways swipe, moving together, each to the `x` given. `done` runs when both arrive. */
export function settlePages(el, elX, next, nextX, done) {
  if (reduce) return done();
  const tl = gsap.timeline({ defaults: { ease: 'power2.out' }, onComplete: done });
  tl.to(el, { x: elX });
  if (next) tl.to(next, { x: nextX }, '<');
}

/* The price-first demo: its three steps appear one after another, each a moment after the last. */
export function demoSteps(steps) {
  if (reduce || !steps.length) return;
  const tl = gsap.timeline({ defaults: { duration: 0.4, ease: 'power1.out' } });
  steps.forEach((step, i) => tl.from(step, { y: 8, autoAlpha: 0, clearProps: CLEAR }, i ? '+=0.3' : 0));
}
