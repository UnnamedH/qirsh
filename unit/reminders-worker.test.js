/* The reminder Worker: who is sent a nudge and when, with a fake store and a fake push service. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanSubscription, handle, runReminders } from '../worker/index.js';
import { b64url, isPushEndpoint, vapidHeader } from '../worker/push.js';

const EP = 'https://fcm.googleapis.com/fcm/send/abc';
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
  'sign',
  'verify',
]);
const publicKey = b64url(await crypto.subtle.exportKey('raw', pair.publicKey));
const privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);

function kv() {
  const m = new Map();
  return {
    m,
    get: async (k, t) => (m.has(k) ? (t === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null),
    put: async (k, v) => void m.set(k, v),
    delete: async (k) => void m.delete(k),
    list: async ({ prefix }) => ({
      keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })),
      list_complete: true,
    }),
  };
}
const env = () => ({
  VAPID_PUBLIC: publicKey,
  VAPID_PRIVATE_JWK: JSON.stringify(privateJwk),
  REMINDERS: kv(),
});
const put = (e, body) =>
  handle(new Request('https://frata.cc/api/reminders', { method: 'PUT', body: JSON.stringify(body) }), e);
// 2026-12-21 18:00 UTC is 20:00 in Beirut (UTC+2 in winter).
const SIX_PM_UTC = new Date('2026-12-21T18:00:00Z');

test('refuses everything until the keys are set up', async () => {
  const res = await handle(new Request('https://frata.cc/api/reminders/key'), { REMINDERS: kv() });
  assert.equal(res.status, 503);
  assert.deepEqual((await res.json()).missing, ['VAPID_PUBLIC', 'VAPID_PRIVATE_JWK']);
});

test('only real push services are accepted', () => {
  assert.ok(isPushEndpoint(EP));
  assert.ok(isPushEndpoint('https://web.push.apple.com/xyz'));
  assert.ok(!isPushEndpoint('https://evil.example.com/fcm.googleapis.com'));
  assert.ok(!isPushEndpoint('http://fcm.googleapis.com/x'));
  assert.equal(cleanSubscription({ endpoint: EP, hour: 25, tz: 'Asia/Beirut' }), null);
  assert.equal(cleanSubscription({ endpoint: EP, hour: 20, tz: 'Not/AZone' }), null);
});

test('the VAPID header is a valid ES256 signature', async () => {
  const h = await vapidHeader(EP, { publicKey, privateJwk, subject: 'https://frata.cc' });
  const [, jwt] = /t=([^,]+)/.exec(h);
  const [a, b, sig] = jwt.split('.');
  const ok = await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    pair.publicKey,
    Buffer.from(sig, 'base64url'),
    new TextEncoder().encode(a + '.' + b),
  );
  assert.ok(ok);
  assert.equal(JSON.parse(Buffer.from(b, 'base64url')).aud, 'https://fcm.googleapis.com');
});

test('sends at the chosen hour in the phone’s time zone, once a day', async () => {
  const e = env();
  await put(e, { endpoint: EP, hour: 20, tz: 'Asia/Beirut', loggedOn: null });
  const calls = [];
  const push = async (url) => (calls.push(url), { status: 201 });
  await runReminders(e, new Date('2026-12-21T17:00:00Z'), push); // 19:00 there
  assert.equal(calls.length, 0);
  assert.deepEqual(await runReminders(e, SIX_PM_UTC, push), { sent: 1 });
  assert.deepEqual(await runReminders(e, SIX_PM_UTC, push), { sent: 0 }); // already nudged today
  assert.equal(calls.length, 1);
});

test('stays quiet when the phone has already added an entry today', async () => {
  const e = env();
  await put(e, { endpoint: EP, hour: 20, tz: 'Asia/Beirut', loggedOn: '2026-12-21' });
  assert.deepEqual(await runReminders(e, SIX_PM_UTC, async () => ({ status: 201 })), { sent: 0 });
});

test('forgets a phone the push service says is gone, and on request', async () => {
  const e = env();
  await put(e, { endpoint: EP, hour: 20, tz: 'Asia/Beirut' });
  await runReminders(e, SIX_PM_UTC, async () => ({ status: 410 }));
  assert.equal(e.REMINDERS.m.size, 0);
  await put(e, { endpoint: EP, hour: 20, tz: 'Asia/Beirut' });
  const del = await handle(
    new Request('https://frata.cc/api/reminders', {
      method: 'DELETE',
      body: JSON.stringify({ endpoint: EP }),
    }),
    e,
  );
  assert.equal(del.status, 200);
  assert.equal(e.REMINDERS.m.size, 0);
});

test('a changed hour keeps today’s "already sent" mark', async () => {
  const e = env();
  await put(e, { endpoint: EP, hour: 20, tz: 'Asia/Beirut' });
  await runReminders(e, SIX_PM_UTC, async () => ({ status: 201 }));
  await put(e, { endpoint: EP, hour: 20, tz: 'Asia/Beirut', loggedOn: null });
  assert.deepEqual(await runReminders(e, SIX_PM_UTC, async () => ({ status: 201 })), { sent: 0 });
});

const test_ = (e, now, push, endpoint = EP) =>
  handle(
    new Request('https://frata.cc/api/reminders/test', {
      method: 'POST',
      body: JSON.stringify({ endpoint }),
    }),
    e,
    now,
    push,
  );

test('a test reminder goes to that phone at once, at most once a minute', async () => {
  const e = env();
  assert.equal((await test_(e, 1000, async () => ({ status: 201 }))).status, 404); // not signed up
  await put(e, { endpoint: EP, hour: 3, tz: 'Asia/Beirut' });
  const calls = [];
  const push = async (url, init) => (calls.push(init.headers), { status: 201 });
  assert.deepEqual(await (await test_(e, 100000, push)).json(), { ok: true, status: 201 });
  assert.equal((await test_(e, 130000, push)).status, 429);
  await put(e, { endpoint: EP, hour: 3, tz: 'Asia/Beirut' }); // saving again doesn't reset the minute
  assert.equal((await test_(e, 130000, push)).status, 429);
  assert.equal(calls.length, 1);
  // 'low' urgency is held back from a phone that is on battery and mobile data.
  assert.equal(calls[0].Urgency, 'normal');
});

test('a test reminder passes on why the push service refused it', async () => {
  const e = env();
  await put(e, { endpoint: EP, hour: 3, tz: 'Asia/Beirut' });
  assert.deepEqual(await (await test_(e, 100000, async () => ({ status: 403 }))).json(), {
    ok: false,
    status: 403,
  });
  e.VAPID_PRIVATE_JWK = 'not a key';
  assert.deepEqual(await (await test_(e, 200000, async () => ({ status: 201 }))).json(), {
    ok: false,
    status: 0,
  });
});
