/* Bottom sheet: opening, closing and drawing whichever form is active. */
import { markSeen } from '../changelog.js';
import { adjustSheet, updateAdjustPreview } from './adjust.js';
import { budgetSheet } from './budget.js';
import { demoSheet, markPriceTipDone } from './demo.js';
import { feedbackSheet } from './feedback.js';
import { txSheet, updatePreview } from './entry.js';
import { newsSheet } from './news.js';
import { plusSheet } from './plus.js';
import { recurringSheet } from './recurring.js';
import { repaySheet } from './payback.js';
import { supportSheet } from './support.js';
import { termsSheet } from './terms.js';
import { fitAllThousands } from '../ui/amount.js';
import { demoSteps, noteBefore, playAfter, sheetIn, sheetOut } from '../ui/motion.js';
import { render } from '../ui/render.js';
import { $ } from '../util.js';

export let form = null,
  sheetKind = null;

export function openSheet(kind) {
  sheetKind = kind;
  $('#toast').hidden = true;
  const sheet = $('#sheet'),
    // One sheet replaced by another is already in place; one still sliding away comes back up.
    opening = sheet.hidden || sheet.inert;
  sheet.inert = false;
  $('#scrim').hidden = false;
  sheet.hidden = false;
  drawSheet();
  if (opening) sheetIn(sheet);
  if (kind === 'demo') demoSteps([...sheet.querySelectorAll('.demo-step')]);
}

/**
 * Closes the sheet: it slides down out of sight, then hides. While it slides it can't be tapped (inert), so a
 * second tap on Save does nothing. `instant` is for a sheet already out of sight, such as one swiped down.
 */
export function closeSheet(instant = false) {
  lastSheet = null;
  if (sheetKind === 'news') markSeen();
  const wasDemo = sheetKind === 'demo';
  if (wasDemo) markPriceTipDone();
  const sheet = $('#sheet'),
    hide = () => {
      if (sheetKind) return; // opened again while it slid away
      sheet.inert = false;
      $('#scrim').hidden = true;
      sheet.hidden = true;
    };
  // Cleared first: hide() checks it, and runs at once when the sheet isn't animated.
  sheetKind = null;
  form = null;
  if (instant || sheet.hidden) hide();
  else {
    sheet.inert = true;
    sheetOut(sheet, hide);
  }
  // The tip banner on Home goes away once the demo has been seen, however it was closed.
  if (wasDemo) render();
}

/* The sheet drawn last: only a redraw of the same sheet is animated, not a new one opening. */
let lastSheet = null;

export function drawSheet() {
  const el = $('#sheet'),
    scroll = el.scrollTop,
    before = lastSheet === sheetKind && !el.hidden ? noteBefore(el) : null;
  const typing = before ? typingIn(el) : null;
  el.innerHTML =
    '<div class="grab"></div>' +
    (sheetKind === 'tx'
      ? txSheet()
      : sheetKind === 'repay'
        ? repaySheet()
        : sheetKind === 'news'
          ? newsSheet()
          : sheetKind === 'demo'
            ? demoSheet()
            : sheetKind === 'adjust'
              ? adjustSheet()
              : sheetKind === 'feedback'
                ? feedbackSheet()
                : sheetKind === 'support'
                  ? supportSheet()
                  : sheetKind === 'plus'
                    ? plusSheet()
                    : sheetKind === 'terms'
                      ? termsSheet()
                      : sheetKind === 'recurring'
                        ? recurringSheet()
                        : budgetSheet());
  // The dialog is named after its title ("New entry", "Frata Plus"…), for screen readers.
  const title = el.querySelector('.sheet-head h2');
  if (title) {
    title.id = 'sheetTitle';
    el.setAttribute('aria-labelledby', 'sheetTitle');
  } else el.removeAttribute('aria-labelledby');
  fitAllThousands(el);
  if (typing) resumeTyping(el, typing);
  if (sheetKind === 'tx') updatePreview();
  if (sheetKind === 'adjust') updateAdjustPreview();
  if (el.querySelector('#f-pay0') && !form.id && !form.noFocus) focusSoon('#f-pay0', 60);
  form.noFocus = true;
  // Keep the person's place in a tall sheet (e.g. all categories open); rewriting the HTML
  // would otherwise jump them back to the top. Restored before the redraw animation measures where things are.
  el.scrollTop = scroll;
  playAfter(el, before);
  lastSheet = sheetKind;
}

/** The text field being typed in, if any, so a redraw can put the cursor back (and the keyboard stays up). */
function typingIn(el) {
  const a = document.activeElement;
  if (!a || !a.id || !el.contains(a) || !a.matches('input:not([type=date]):not([type=checkbox])'))
    return null;
  let start = null,
    end = null;
  try {
    start = a.selectionStart;
    end = a.selectionEnd;
  } catch (e) {}
  return { id: a.id, start, end };
}

/* The field the redraw put the cursor back in: focusSoon() may move off it, since the person didn't choose it. */
let resumed = null;

function resumeTyping(el, t) {
  const n = el.querySelector('#' + CSS.escape(t.id));
  if (!n) return;
  resumed = n;
  try {
    n.focus({ preventScroll: true });
    if (t.start != null) n.setSelectionRange(t.start, t.end);
  } catch (e) {}
}

/**
 * Puts the cursor in a field once the sheet has settled. If the person has already tapped into a
 * field by then (quick typists, slow phones), it stays where they put it: moving it would send what
 * they type next into the wrong field.
 */
export function focusSoon(selector, ms = 40) {
  setTimeout(() => {
    const active = document.activeElement;
    if (active && active !== resumed && active.matches && active.matches('input, textarea, select')) return;
    const n = $(selector);
    try {
      if (n) n.focus();
    } catch (e) {}
  }, ms);
}

export function setForm(value) {
  form = value;
  return value;
}
