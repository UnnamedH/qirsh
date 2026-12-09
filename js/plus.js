/* Frata Plus: whether this copy is unlocked, from the code saved with the data (checked offline). */
import { EXTRA_UNLOCK_KEYS, UNLOCK_KEY } from './config.js';
import { checkCodeAny, lapsed, readCodeAny } from './core/plus.js';
import { state } from './state.js';
import { render } from './ui/render.js';

const trusted = () => [UNLOCK_KEY, ...EXTRA_UNLOCK_KEYS];
const subtle = () => (globalThis.crypto && globalThis.crypto.subtle) || null;

/* Plus is only offered once there's a key to check codes with; until then its features are open. */
export const plusOffered = () => !!UNLOCK_KEY;

/* The last code read and who it was made for (null if it isn't genuine). Checking is async, so the answer is
   kept: views ask for it while drawing. Data can change under us (a restored backup, the other open copy), so
   it's keyed on the code itself. What's kept is the reading without the expiry applied: whether the code has
   run out is worked out each time it's asked, so it also lapses while the app is open, and can say when. */
let known = { code: '', read: null };
let pending = '';

/** The saved code's reading, once checked, or null (not yet checked, or not genuine). */
function savedCode() {
  const code = (state.unlock && state.unlock.code) || '';
  if (!code) return null;
  if (code === known.code) return known.read;
  if (code !== pending) {
    pending = code;
    readCodeAny(code, trusted(), subtle()).then((read) => {
      known = { code, read };
      if (pending === code) pending = '';
      if (read) render();
    });
  }
  return null;
}

/** Who this copy was unlocked for, or null while locked (or while the saved code is still being checked, or after it ran out). */
export function plusInfo() {
  const read = savedCode();
  return read && !lapsed(read, new Date()) ? read : null;
}

/** The last day of the saved code if it's genuine but has run out, for saying so; otherwise null. */
export function plusExpired() {
  const read = savedCode();
  return read && lapsed(read, new Date()) ? read.expires || null : null;
}

/** The last day of a typed code if it's genuine but has run out; otherwise null. */
export async function expiredOn(typed) {
  const read = await readCodeAny(String(typed || '').replace(/\s+/g, ''), trusted(), subtle());
  return read && lapsed(read, new Date()) ? read.expires || null : null;
}

/** Whether the paid features are open: unlocked, or Plus not offered at all. */
export const hasPlus = () => !plusOffered() || !!plusInfo();

/**
 * Checks a typed code and, if it's genuine, saves it with the data. The caller commits.
 * @returns {Promise<{ name: string, date: string, expires?: string } | null>}
 */
export async function tryUnlock(typed) {
  const code = String(typed || '').replace(/\s+/g, '');
  const info = await checkCodeAny(code, trusted(), subtle());
  if (!info) return null;
  known = { code, read: info };
  state.unlock = { code };
  return info;
}
