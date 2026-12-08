/* Movement between one drawing of a screen and the next. Screens are redrawn from scratch (innerHTML), so a CSS
   transition never sees anything change: the elements are new. Instead the old state is noted just before a redraw
   and the new elements are animated from it just after (the "FLIP" technique): a segmented control's highlight
   slides to the new choice, a chevron turns, a panel that opens fades down into place (and one that closes fades up
   before it goes), and a picked pie slice or Trends bar eases into its new look. Timings and easings are the same CSS
   variables as everything else; only transform and opacity move; with reduced motion nothing does. */

const reduced = () => !window.matchMedia || matchMedia('(prefers-reduced-motion: reduce)').matches;
const root = () => getComputedStyle(document.documentElement);
/** A duration variable (like "0.2s") in milliseconds. */
const ms = (name, fallback) => {
  const v = parseFloat(root().getPropertyValue(name));
  return isFinite(v) ? v * 1000 : fallback;
};
const easing = (name) => root().getPropertyValue(name).trim() || 'ease-out';

/* What identifies "the same thing" across a redraw. */
const segKey = (seg) => {
  const b = seg.querySelector('button[data-act]');
  return b ? b.dataset.act + '|' + (b.dataset.id || '') : null;
};
const toggleKey = (t) => t.dataset.act + '|' + (t.dataset.v || '') + '|' + (t.dataset.id || '');
/* Things whose look changes with a choice, by selector and key: the pie's slices and the Trends bars. */
const MORPH = [
  ['.pie circle[data-id]', (e) => 'pie|' + e.dataset.id],
  ['.trend-col[data-v] .trend-bar', (e) => 'bar|' + e.closest('.trend-col').dataset.v],
];

/** The panel a toggle opens and closes (its aria-controls), if it's on screen. */
const panelOf = (t) => {
  const id = t.getAttribute('aria-controls');
  return id ? document.getElementById(id) : null;
};

/**
 * Notes what's on screen in `el` before it is redrawn. Returns null when there's nothing to animate (reduced motion,
 * or a browser without the Web Animations API).
 * @param {Element | null} el
 */
export function noteBefore(el) {
  if (!el || reduced() || typeof el.animate !== 'function') return null;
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
      turn: svg ? getComputedStyle(svg).transform : null,
    });
  });
  for (const [sel, key] of MORPH)
    el.querySelectorAll(sel).forEach((e) => {
      const cs = getComputedStyle(e);
      morph.set(key(e), { opacity: cs.opacity, transform: cs.transform });
    });
  return { segs, toggles, morph };
}

/**
 * Animates `el`'s new drawing from what `noteBefore` saw.
 * @param {Element | null} el
 * @param {ReturnType<typeof noteBefore>} before
 */
export function playAfter(el, before) {
  if (!el || !before || reduced()) return;
  const dur = ms('--dur', 200),
    fast = ms('--dur-fast', 150),
    out = easing('--ease-out');
  // A segmented control's highlight slides from the old choice to the new one. The highlight is a stand-in laid
  // under the buttons for the slide; the chosen button's own background is hidden until it lands.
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
    Object.assign(glide.style, {
      left: left + 'px',
      top: top + 'px',
      width: r.width + 'px',
      height: r.height + 'px',
    });
    seg.appendChild(glide);
    on.classList.add('gliding');
    const a = glide.animate(
      [
        { transform: `translate(${was.left - left}px, ${was.top - top}px) scaleX(${was.width / r.width})` },
        { transform: 'none' },
      ],
      { duration: dur, easing: out },
    );
    a.onfinish = a.oncancel = () => {
      glide.remove();
      on.classList.remove('gliding');
    };
  });
  // A toggle that changed: its chevron turns, and a panel that has just opened fades down into place.
  el.querySelectorAll('[aria-expanded][data-act]').forEach((t) => {
    const was = before.toggles.get(toggleKey(t)),
      open = t.getAttribute('aria-expanded') === 'true';
    if (!was || was.open === open) return;
    const svg = t.querySelector('svg');
    if (svg && was.turn) {
      const now = getComputedStyle(svg).transform;
      if (now !== was.turn)
        svg.animate([{ transform: was.turn }, { transform: now }], { duration: fast, easing: out });
    }
    const p = open && panelOf(t);
    if (p)
      p.animate(
        [
          { opacity: 0, transform: 'translateY(-6px)' },
          { opacity: 1, transform: 'none' },
        ],
        {
          duration: dur,
          easing: out,
        },
      );
  });
  // A pie slice or a Trends bar whose look changed eases into it.
  for (const [sel, key] of MORPH)
    el.querySelectorAll(sel).forEach((e) => {
      const was = before.morph.get(key(e));
      if (!was) return;
      const cs = getComputedStyle(e);
      if (was.opacity === cs.opacity && was.transform === cs.transform) return;
      e.animate(
        [
          { opacity: was.opacity, transform: was.transform },
          { opacity: cs.opacity, transform: cs.transform },
        ],
        { duration: fast, easing: out },
      );
    });
}

/**
 * When a tap is about to close an open panel, fades the panel up and out first. Resolves when it's gone (at once with
 * reduced motion, or when there's nothing to close); the caller then carries out the tap.
 * @param {Element} t the element tapped
 * @returns {Promise<void> | null} null when the tap closes nothing
 */
export function closePanel(t) {
  if (t.getAttribute('aria-expanded') !== 'true') return null;
  const p = panelOf(t);
  if (!p || reduced() || typeof p.animate !== 'function') return null;
  const a = p.animate(
    [
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: 'translateY(-6px)' },
    ],
    {
      duration: ms('--dur-fast', 150),
      easing: easing('--ease-in'),
      fill: 'forwards',
    },
  );
  return a.finished.then(
    () => {},
    () => {},
  );
}
