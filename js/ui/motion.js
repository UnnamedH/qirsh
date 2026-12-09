/* Every animation in the app, made with GSAP: slides between tabs and periods, sheets, presses, and the redraw
   animations (sliders, toggles, pie and Trends picks). */
import { gsap } from '../vendor/gsap.js';

// 1. Setup, once for the app: one feel for every tween unless it says otherwise.
gsap.defaults({ duration: 0.2, ease: 'power3.out' });

/* GSAP's ticker asks for a frame on every screen refresh from its first animation on, even with nothing moving,
   which keeps a phone working while the app just sits open. It goes to sleep once nothing is left to play; any new
   animation wakes it again (GSAP does that itself), so an idle app costs nothing. Only after two idle ticks in a
   row: a new tween wakes the ticker, which ticks at once, before the tween has joined the timeline, and sleeping
   then would strand it. A delayed tween that hasn't started counts as something to play. */
let idleTicks = 0;
gsap.ticker.add(() => {
  const playing = gsap.globalTimeline.getChildren(false, true, true).some((a) => !a.paused());
  idleTicks = playing ? 0 : idleTicks + 1;
  if (idleTicks >= 2) {
    idleTicks = 0;
    gsap.ticker.sleep();
  }
});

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

/* The sheet's slide in or out, kept so the next one can stop it: killTweensOf() doesn't reach tweens inside a
   timeline, and a slide-out left running would hide the sheet and clear its styles in the middle of a rise. */
let sheetTl = null;
const stopSheet = () => {
  if (sheetTl) sheetTl.kill();
  sheetTl = null;
};

/* A sheet slides all the way up from the bottom edge as it opens, the page behind dimming with it. The stylesheet
   centres it with translateX(-50%); xPercent does the same while the tween runs, so the two agree. */
export function sheetIn(sheet) {
  stopSheet();
  const scrim = document.getElementById('scrim');
  gsap.set(scrim, { clearProps: 'pointerEvents' });
  if (reduce) return gsap.set([sheet, scrim], { clearProps: CLEAR });
  sheetTl = gsap.timeline({ defaults: { duration: 0.32, ease: 'power3.out' } });
  sheetTl
    .fromTo(sheet, { x: 0, xPercent: -50, y: 0, yPercent: 100 }, { yPercent: 0, clearProps: CLEAR })
    .fromTo(scrim, { opacity: 0 }, { opacity: 1, clearProps: 'opacity' }, '<');
}

/**
 * A sheet slides back down out of sight as it closes, and the page behind brightens with it; `done` then hides
 * them. The dimmed page stops catching taps at once, so what's behind can be tapped straight away.
 */
export function sheetOut(sheet, done) {
  stopSheet();
  if (reduce) return done();
  const scrim = document.getElementById('scrim');
  gsap.set(scrim, { pointerEvents: 'none' });
  sheetTl = gsap.timeline({
    defaults: { duration: 0.22, ease: 'power2.in' },
    onComplete: () => {
      sheetTl = null;
      done();
      gsap.set(sheet, { clearProps: CLEAR });
      gsap.set(scrim, { clearProps: 'opacity,pointerEvents' });
    },
  });
  sheetTl.to(sheet, { x: 0, xPercent: -50, yPercent: 100 }).to(scrim, { opacity: 0 }, '<');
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

// 4. Redraws. Views and sheets are drawn again from scratch (innerHTML), so nothing on screen "changes": the
//    elements are new. noteBefore() reads the old look just before a redraw and playAfter() animates the new
//    elements from it just after (FLIP). All reads happen in noteBefore, all writes in playAfter.

/* What identifies "the same thing" across a redraw. */
const segKey = (seg) => {
  const b = seg.querySelector('button[data-act]');
  return b ? b.dataset.act + '|' + (b.dataset.id || '') : null;
};
const toggleKey = (t) => t.dataset.act + '|' + (t.dataset.v || '') + '|' + (t.dataset.id || '');
/* Things whose look changes with a pick, by selector and key: the pie's slices and the Trends bars. */
const MORPH = [
  ['.pie circle[data-id]', (e) => 'pie|' + e.dataset.id],
  ['.trend-col[data-v] .trend-bar', (e) => 'bar|' + e.closest('.trend-col').dataset.v],
];

/** The panel a toggle opens and closes (its aria-controls), if it's on screen. */
const panelOf = (t) => {
  const id = t.getAttribute('aria-controls');
  return id ? document.getElementById(id) : null;
};

/* The scale a CSS transform gives (a pie slice that is picked grows to 1.07), read from its matrix. */
const scaleOf = (e) => {
  const t = getComputedStyle(e).transform;
  return t && t !== 'none' ? new DOMMatrix(t).a : 1;
};

/** Notes what's on screen in `el` before it is redrawn, or null when nothing would be animated. */
export function noteBefore(el) {
  if (!el || reduce) return null;
  const segs = new Map(),
    toggles = new Map(),
    morph = new Map();
  el.querySelectorAll('.seg').forEach((seg) => {
    const k = segKey(seg),
      on = seg.querySelector('[aria-pressed="true"]');
    if (!k || !on) return;
    // Two controls alike can't be told apart after the redraw, so neither slides.
    if (segs.has(k)) return segs.set(k, null);
    const s = seg.getBoundingClientRect(),
      r = on.getBoundingClientRect();
    segs.set(k, { left: r.left - s.left, top: r.top - s.top, width: r.width });
  });
  el.querySelectorAll('[aria-expanded][data-act]').forEach((t) => {
    const svg = t.querySelector('svg');
    toggles.set(toggleKey(t), {
      open: t.getAttribute('aria-expanded') === 'true',
      turn: svg ? gsap.getProperty(svg, 'rotation') : null,
    });
  });
  for (const [sel, key] of MORPH)
    el.querySelectorAll(sel).forEach((e) =>
      morph.set(key(e), { opacity: +getComputedStyle(e).opacity, scale: scaleOf(e) }),
    );
  return { segs, toggles, morph };
}

/** Animates `el`'s new drawing from what noteBefore() saw. */
export function playAfter(el, before) {
  if (!el || !before || reduce) return;
  // A segmented control's highlight slides from the old choice to the new one. The highlight is a stand-in laid
  // under the buttons for the slide (.seg-glide); the chosen button's own background waits until it lands.
  el.querySelectorAll('.seg').forEach((seg) => {
    const k = segKey(seg),
      was = k && before.segs.get(k),
      on = seg.querySelector('[aria-pressed="true"]');
    if (!was || !on) return;
    const s = seg.getBoundingClientRect(),
      r = on.getBoundingClientRect(),
      left = r.left - s.left,
      top = r.top - s.top;
    if (Math.abs(was.left - left) < 1 && Math.abs(was.top - top) < 1 && Math.abs(was.width - r.width) < 1)
      return;
    const glide = document.createElement('span');
    glide.className = 'seg-glide';
    glide.setAttribute('aria-hidden', 'true');
    gsap.set(glide, { left, top, width: r.width, height: r.height });
    seg.appendChild(glide);
    on.classList.add('gliding');
    const landed = () => {
      glide.remove();
      on.classList.remove('gliding');
    };
    gsap.fromTo(
      glide,
      { x: was.left - left, y: was.top - top, scaleX: was.width / r.width, transformOrigin: 'left center' },
      { x: 0, y: 0, scaleX: 1, ease: 'power2.out', onComplete: landed, onInterrupt: landed },
    );
  });
  // A toggle that changed: its chevron turns, and a panel that has just opened fades down into place.
  el.querySelectorAll('[aria-expanded][data-act]').forEach((t) => {
    const was = before.toggles.get(toggleKey(t)),
      open = t.getAttribute('aria-expanded') === 'true';
    if (!was || was.open === open) return;
    const svg = t.querySelector('svg');
    if (svg && was.turn !== null) {
      const now = gsap.getProperty(svg, 'rotation');
      if (now !== was.turn)
        gsap.fromTo(
          svg,
          { rotation: was.turn },
          { rotation: now, duration: 0.15, ease: 'power2.out', clearProps: 'transform' },
        );
    }
    const p = open && panelOf(t);
    // Opacity, not autoAlpha: the panel is readable and tappable from its first frame.
    if (p) gsap.fromTo(p, { y: -6, opacity: 0 }, { y: 0, opacity: 1, ease: 'power2.out', clearProps: CLEAR });
  });
  // A pie slice or a Trends bar whose look changed eases into it. A slice's size is eased through the --grow
  // variable its CSS scales by, not with GSAP's scale: GSAP scales SVG about its own origin and leaves a transform
  // attribute behind, which moves the slice off the ring's centre.
  for (const [sel, key] of MORPH)
    el.querySelectorAll(sel).forEach((e) => {
      const was = before.morph.get(key(e));
      if (!was) return;
      const opacity = +getComputedStyle(e).opacity,
        scale = scaleOf(e);
      if (was.opacity === opacity && was.scale === scale) return;
      gsap.fromTo(
        e,
        { opacity: was.opacity, '--grow': was.scale },
        { opacity, '--grow': scale, duration: 0.15, ease: 'power2.out', clearProps: 'opacity,--grow' },
      );
    });
}

/**
 * When a tap is about to close an open panel, fades the panel up and out first. Resolves when it's gone; the caller
 * then carries out the tap. Null when the tap closes nothing, or with reduced motion (the tap happens at once).
 */
export function closePanel(t) {
  if (reduce || t.getAttribute('aria-expanded') !== 'true') return null;
  const p = panelOf(t);
  if (!p) return null;
  return new Promise((resolve) =>
    gsap.to(p, {
      y: -6,
      autoAlpha: 0,
      duration: 0.15,
      ease: 'power2.in',
      onComplete: resolve,
      onInterrupt: resolve,
    }),
  );
}
