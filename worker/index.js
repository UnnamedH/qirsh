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

/** @param {Request} req @param {any} env */
export async function handle(req, env) {
  const url = new URL(req.url);
  // Names only, never values, so a half-finished setup can be diagnosed by opening /api/reminders/key.
  const missing = ['VAPID_PUBLIC', 'VAPID_PRIVATE_JWK', 'REMINDERS'].filter((k) => !env[k]);
  if (missing.length) return json({ error: 'Reminders are not set up', missing }, 503);
  if (url.pathname === '/api/reminders/key' && req.method === 'GET') return json({ key: env.VAPID_PUBLIC });
  if (url.pathname !== '/api/reminders') return json({ error: 'Not found' }, 404);
  if (req.method !== 'PUT' && req.method !== 'DELETE') return json({ error: 'Method not allowed' }, 405);
  const text = await req.text();
  if (text.length > 4000) return json({ error: 'Too large' }, 413);
  let body = null;
  try {
    body = JSON.parse(text);
  } catch (e) {}
  if (req.method === 'DELETE') {
    if (!body || !isPushEndpoint(body.endpoint)) return json({ error: 'Bad request' }, 400);
    await env.REMINDERS.delete(await idOf(body.endpoint));
    return json({ ok: true });
  }
  const sub = cleanSubscription(body);
  if (!sub) return json({ error: 'Bad request' }, 400);
  const id = await idOf(sub.endpoint);
  const old = await env.REMINDERS.get(id, 'json');
  await env.REMINDERS.put(id, JSON.stringify({ ...sub, sentOn: old ? old.sentOn || null : null }));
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
  const vapid = {
    publicKey: env.VAPID_PUBLIC,
    privateJwk: JSON.parse(env.VAPID_PRIVATE_JWK),
    subject: env.VAPID_SUBJECT || 'https://frata.cc',
  };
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
