/* Frata's reminder Worker: keeps each opted-in phone's push address and sends the daily nudge on time. */
import { isPushEndpoint, sendPush } from './push.js';

const JSON_HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });

const ymdIn = (now, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(now);
const hourIn = (now, tz) =>
  +new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hour12: false }).format(now) % 24;

export function validTimeZone(tz) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return typeof tz === 'string' && tz.length < 60;
  } catch (e) {
    return false;
  }
}

async function idOf(endpoint) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  return 'sub:' + [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Checks what a phone sent; anything odd is refused so the store only ever holds what the cron expects. */
export function cleanSubscription(body) {
  if (!body || typeof body !== 'object') return null;
  const { endpoint, hour, tz, loggedOn } = body;
  if (!isPushEndpoint(endpoint) || !Number.isInteger(hour) || hour < 0 || hour > 23 || !validTimeZone(tz))
    return null;
  return {
    endpoint,
    hour,
    tz,
    // The day (in the phone's own calendar) it last added an entry, so a nudge isn't sent to someone who has.
    loggedOn: typeof loggedOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(loggedOn) ? loggedOn : null,
  };
}

const vapidFrom = (env) => ({
  publicKey: env.VAPID_PUBLIC,
  privateJwk: JSON.parse(env.VAPID_PRIVATE_JWK),
  subject: env.VAPID_SUBJECT || 'https://frata.cc',
});

/** How long before the same phone can ask for another test. */
const TEST_GAP_MS = 60000;

/**
 * "Send a test": pushes to one saved phone straight away. The timer never runs on a preview, and this also
 * passes the push service's answer back, so a failure can be told apart from a phone that hides the message.
 */
async function sendTest(env, body, now, fetchFn) {
  if (!body || !isPushEndpoint(body.endpoint)) return json({ error: 'Bad request' }, 400);
  const id = await idOf(body.endpoint);
  const sub = await env.REMINDERS.get(id, 'json');
  if (!sub) return json({ error: 'This phone is not signed up' }, 404);
  if (sub.testedAt && now - sub.testedAt < TEST_GAP_MS) return json({ error: 'Too soon' }, 429);
  await env.REMINDERS.put(id, JSON.stringify({ ...sub, testedAt: now }));
  let status;
  try {
    status = await sendPush(sub.endpoint, vapidFrom(env), fetchFn);
  } catch (e) {
    return json({ ok: false, status: 0 });
  }
  if (status === 404 || status === 410) await env.REMINDERS.delete(id);
  return json({ ok: status >= 200 && status < 300, status });
}

/** @param {Request} req @param {any} env */
export async function handle(req, env, now = Date.now(), fetchFn = fetch) {
  const url = new URL(req.url);
  // Names only, never values, so a half-finished setup can be diagnosed by opening /api/reminders/key.
  const missing = ['VAPID_PUBLIC', 'VAPID_PRIVATE_JWK', 'REMINDERS'].filter((k) => !env[k]);
  if (missing.length) return json({ error: 'Reminders are not set up', missing }, 503);
  if (url.pathname === '/api/reminders/key' && req.method === 'GET') return json({ key: env.VAPID_PUBLIC });
  const test = url.pathname === '/api/reminders/test';
  if (!test && url.pathname !== '/api/reminders') return json({ error: 'Not found' }, 404);
  if (test ? req.method !== 'POST' : req.method !== 'PUT' && req.method !== 'DELETE')
    return json({ error: 'Method not allowed' }, 405);
  const text = await req.text();
  if (text.length > 4000) return json({ error: 'Too large' }, 413);
  let body = null;
  try {
    body = JSON.parse(text);
  } catch (e) {}
  if (test) return sendTest(env, body, now, fetchFn);
  if (req.method === 'DELETE') {
    if (!body || !isPushEndpoint(body.endpoint)) return json({ error: 'Bad request' }, 400);
    await env.REMINDERS.delete(await idOf(body.endpoint));
    return json({ ok: true });
  }
  const sub = cleanSubscription(body);
  if (!sub) return json({ error: 'Bad request' }, 400);
  const id = await idOf(sub.endpoint);
  const old = await env.REMINDERS.get(id, 'json');
  await env.REMINDERS.put(
    id,
    JSON.stringify({ ...sub, sentOn: old?.sentOn || null, testedAt: old?.testedAt || null }),
  );
  return json({ ok: true });
}

/**
 * Hourly: sends to everyone whose chosen hour it is where they live, unless they have already added an
 * entry today or were already nudged today. A push service saying the phone is gone removes it.
 * @param {any} env
 * @param {Date} now
 * @param {typeof fetch} fetchFn
 */
export async function runReminders(env, now = new Date(), fetchFn = fetch) {
  if (!env.VAPID_PUBLIC || !env.VAPID_PRIVATE_JWK || !env.REMINDERS) return { sent: 0 };
  const vapid = vapidFrom(env);
  let sent = 0,
    cursor;
  do {
    const page = await env.REMINDERS.list({ prefix: 'sub:', cursor });
    for (const { name } of page.keys) {
      const sub = await env.REMINDERS.get(name, 'json');
      if (!sub) continue;
      const today = ymdIn(now, sub.tz);
      if (hourIn(now, sub.tz) !== sub.hour || sub.loggedOn === today || sub.sentOn === today) continue;
      const status = await sendPush(sub.endpoint, vapid, fetchFn).catch(() => 0);
      if (status === 404 || status === 410) await env.REMINDERS.delete(name);
      else if (status >= 200 && status < 300) {
        sent++;
        await env.REMINDERS.put(name, JSON.stringify({ ...sub, sentOn: today }));
      }
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return { sent };
}

export default {
  fetch: (req, env) => handle(req, env),
  scheduled: (event, env, ctx) => ctx.waitUntil(runReminders(env)),
};
