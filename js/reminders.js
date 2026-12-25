/* Daily "add your expenses" reminders: asks the phone for push permission and tells Frata's server when to nudge. */
import { usualHour, usualMissing } from './core/hints.js';
import { STANDALONE, IOS } from './pwa.js';
import { isSampleTx } from './sample.js';
import { state } from './state.js';
import { addDays, ymd } from './util.js';

const API = '/api/reminders';

/** 'checking' | 'unsupported' | 'unavailable' | 'install' | 'blocked' | 'off' | 'on' | 'busy' */
export let reminderStatus = 'checking';
let started = false;

function setStatus(s) {
  reminderStatus = s;
  window.dispatchEvent(new Event('qirsh:reminders'));
}

const capable = () =>
  location.protocol !== 'file:' &&
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window;

/** True when an entry of the person's own is dated today, so there is nothing to nudge about. */
export function loggedToday(s = state, today = ymd(new Date())) {
  return s.tx.some((t) => t.date === today && !isSampleTx(t));
}

const subscription = () =>
  navigator.serviceWorker.ready.then((reg) => reg.pushManager.getSubscription()).catch(() => null);

/** Works out what Settings should offer. Runs once, when Settings is first drawn. */
export async function checkReminders() {
  if (started) return;
  started = true;
  // iPhone only allows push for an installed Home Screen app, so say so instead of hiding the switch.
  if (IOS && !STANDALONE && 'serviceWorker' in navigator) return setStatus('install');
  if (!capable()) return setStatus('unsupported');
  try {
    // A server that isn't set up (or no connection) means reminders can't be promised, so they aren't offered.
    const res = await fetch(API + '/key', { cache: 'no-store' });
    if (!res.ok) return setStatus('unavailable');
  } catch (e) {
    return setStatus('unavailable');
  }
  if (Notification.permission === 'denied') return setStatus('blocked');
  setStatus((await subscription()) && state.settings.reminders ? 'on' : 'off');
}

/** @param {string} b64 */
const keyBytes = (b64) =>
  Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** The hour the nudge comes at: learned on the phone from when entries are usually added, so only the hour leaves it. */
export const reminderHour = () =>
  usualHour(
    state.tx.filter((t) => !isSampleTx(t)),
    Date.now(),
  );

const payload = (sub) => ({
  endpoint: sub.endpoint,
  hour: reminderHour(),
  tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
  loggedOn: loggedToday() ? ymd(new Date()) : null,
});

const put = (sub) =>
  fetch(API, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload(sub)),
  });

/** Turns reminders on. Call it straight from a tap: the permission question needs one. @returns {Promise<string>} a message if it failed */
export async function enableReminders() {
  setStatus('busy');
  try {
    if ((await Notification.requestPermission()) !== 'granted') {
      setStatus(Notification.permission === 'denied' ? 'blocked' : 'off');
      return 'Reminders need notifications allowed for Frata.';
    }
    const { key } = await (await fetch(API + '/key', { cache: 'no-store' })).json();
    const reg = await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ||
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
    if (!(await put(sub)).ok) throw new Error('save failed');
    state.settings.reminders = true;
    writeHints();
    setStatus('on');
    return '';
  } catch (e) {
    setStatus('off');
    return 'Couldn’t turn reminders on. Check your connection and try again.';
  }
}

export async function disableReminders() {
  const sub = await subscription();
  state.settings.reminders = false;
  setStatus('off');
  if (!sub) return;
  fetch(API, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint: sub.endpoint }),
  }).catch(() => {});
  sub.unsubscribe().catch(() => {});
}

/** Asks the server to push to this phone now. @returns {Promise<string>} what happened, for a toast */
export async function testReminder() {
  try {
    const sub = await subscription();
    // Saved again first, in case the server has lost this phone.
    if (!sub || !(await put(sub)).ok) return 'Couldn’t reach the server. Turn reminders off and on again.';
    const res = await fetch(API + '/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: sub.endpoint }),
    });
    if (res.status === 429) return 'Wait a minute before sending another test.';
    const r = await res.json();
    if (r.ok) return 'Test sent. It should pop up in a few seconds.';
    return 'The test couldn’t be sent (error ' + (r.status ?? res.status) + ').';
  } catch (e) {
    return 'Couldn’t send a test. Check your connection and try again.';
  }
}

let timer = null;
let lastSent = '';

/* The words for the smart reminder are worked out here and left for the service worker in Cache Storage, which
   it can read when a push arrives. They never go to the server. */
export const HINTS_CACHE = 'frata-hints';

export async function writeHints() {
  if (!('caches' in window)) return;
  try {
    // Off: remove the hint, but don't create the cache just to find it empty.
    if (!(state.settings.reminders && state.settings.reminderSmart))
      return void ((await caches.has(HINTS_CACHE)) && (await caches.delete(HINTS_CACHE)));
    const c = await caches.open(HINTS_CACHE);
    const now = new Date();
    const today = ymd(now);
    const own = { tx: state.tx.filter((t) => !isSampleTx(t)), categories: state.categories };
    // `items` is what is still missing today; `usual` is for a later day on which the app isn't opened, when
    // nothing can have been added yet, so everything usual is missing.
    const usual = usualMissing(own, ymd(addDays(now, 1)));
    await c.put(
      'hints',
      new Response(JSON.stringify({ day: today, items: usualMissing(own, today), usual })),
    );
  } catch (e) {}
}

/** Tells the server the reminder hour or today's logging changed. Quiet when reminders are off or offline. */
export function syncReminders() {
  writeHints();
  if (!state.settings.reminders || !capable()) return;
  clearTimeout(timer);
  timer = setTimeout(async () => {
    const sub = await subscription();
    if (!sub) return;
    const body = JSON.stringify(payload(sub));
    if (body === lastSent) return;
    try {
      if ((await put(sub)).ok) lastSent = body;
    } catch (e) {}
  }, 1500);
}
