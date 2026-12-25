/* Web Push for Frata's reminders: the VAPID login the push services ask for, and the (empty) push itself. */

const enc = new TextEncoder();

/** @param {Uint8Array | ArrayBuffer} bytes */
export function b64url(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (const b of u8) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/* Only the big browsers' own push services are ever called, so a made-up "endpoint" can't make the Worker
   fetch an address of someone's choosing. */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /(^|\.)push\.apple\.com$/,
  /(^|\.)notify\.windows\.com$/,
];

/** @param {unknown} endpoint */
export function isPushEndpoint(endpoint) {
  if (typeof endpoint !== 'string' || endpoint.length > 1000) return false;
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && PUSH_HOSTS.some((re) => re.test(u.hostname));
  } catch (e) {
    return false;
  }
}

/**
 * The `Authorization` header that proves the push comes from Frata's server.
 * @param {string} endpoint
 * @param {{ publicKey: string, privateJwk: JsonWebKey, subject: string }} vapid
 * @param {number} nowMs
 */
export async function vapidHeader(endpoint, vapid, nowMs = Date.now()) {
  const head = b64url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64url(
    enc.encode(
      JSON.stringify({
        aud: new URL(endpoint).origin,
        exp: Math.floor(nowMs / 1000) + 12 * 3600,
        sub: vapid.subject,
      }),
    ),
  );
  const key = await crypto.subtle.importKey(
    'jwk',
    vapid.privateJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    enc.encode(head + '.' + body),
  );
  return 'vapid t=' + head + '.' + body + '.' + b64url(sig) + ', k=' + vapid.publicKey;
}

/**
 * Sends one push with no body: the app's service worker picks the words itself, so nothing about the person
 * ever goes through the push service. Returns the push service's status (404/410 mean the phone has gone).
 */
export async function sendPush(endpoint, vapid, fetchFn = fetch) {
  const res = await fetchFn(endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidHeader(endpoint, vapid),
      TTL: String(6 * 3600), // a reminder that is hours late is worse than none
      // 'low' is only delivered to a phone on power or Wi-Fi, so one out and about would get nothing.
      Urgency: 'normal',
    },
  });
  return res.status;
}
