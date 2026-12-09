/* Frata Plus unlock codes: read one and check its signature. Pure: the key and WebCrypto are passed in. */

/*
 * A code is `FRATA1-<payload>.<signature>`, both base64url. The payload is JSON: `n` the buyer's name
 * (shown back to them) and `d` the day it was made. The maker signs it with a private key that never
 * leaves their computer (scripts/unlock-codes.mjs); the app holds only the public key, so it can check a
 * code offline but can't make one. ECDSA P-256 with SHA-256, signature as 64 raw bytes (r then s), the
 * form WebCrypto produces and expects.
 */
export const CODE_PREFIX = 'FRATA1-';

/** @param {string} s */
const fromB64url = (s) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

/**
 * Splits a pasted code into its parts, forgiving spaces and line breaks from messaging apps.
 * @param {string} code
 * @returns {{ payload: string, sig: string } | null}
 */
export function splitCode(code) {
  const c = String(code || '').replace(/\s+/g, '');
  if (!c.startsWith(CODE_PREFIX)) return null;
  const [payload, sig, extra] = c.slice(CODE_PREFIX.length).split('.');
  if (!payload || !sig || extra !== undefined) return null;
  if (!/^[\w-]+$/.test(payload) || !/^[\w-]+$/.test(sig)) return null;
  return { payload, sig };
}

/** A date as the local yyyy-mm-dd the codes use, never through UTC, so the day matches the person's own. */
const localYmd = (/** @type {Date} */ d) =>
  d.getFullYear() +
  '-' +
  String(d.getMonth() + 1).padStart(2, '0') +
  '-' +
  String(d.getDate()).padStart(2, '0');

/** Whether `s` is a real calendar date written yyyy-mm-dd. */
const isDay = (/** @type {unknown} */ s) => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(y, m - 1, d);
  return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d;
};

/**
 * Reads a code whose signature checks out, without looking at whether it has expired. A code may carry an `e`
 * day it works up to and including; with none, it works for good, as the first codes did. A code with a broken
 * `e` isn't one the maker made, so it isn't read at all. Never throws.
 * @param {string} code
 * @param {JsonWebKey | null} publicKey
 * @param {SubtleCrypto} subtle
 * @returns {Promise<{ name: string, date: string, expires?: string } | null>}
 */
export async function readCode(code, publicKey, subtle) {
  const parts = splitCode(code);
  if (!parts || !publicKey || !subtle) return null;
  try {
    const key = await subtle.importKey('jwk', publicKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, [
      'verify',
    ]);
    const ok = await subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      fromB64url(parts.sig),
      new TextEncoder().encode(parts.payload),
    );
    if (!ok) return null;
    const p = JSON.parse(new TextDecoder().decode(fromB64url(parts.payload)));
    if (p.e !== undefined && !isDay(p.e)) return null;
    return {
      name: typeof p.n === 'string' ? p.n.slice(0, 60) : '',
      date: typeof p.d === 'string' ? p.d.slice(0, 10) : '',
      ...(p.e !== undefined ? { expires: p.e } : {}),
    };
  } catch (e) {
    return null;
  }
}

/**
 * Whether a code read by `readCode` has run out by `today`: its last day was before today.
 * @param {{ expires?: string }} info
 * @param {Date} today
 */
export const lapsed = (info, today) => !!info.expires && info.expires < localYmd(today);

/**
 * Checks a code against the public key. Resolves to who it was made for, or null if it isn't genuine or has
 * expired. Never throws: a mistyped or tampered code is simply not valid.
 * @param {string} code
 * @param {JsonWebKey | null} publicKey
 * @param {SubtleCrypto} subtle
 * @param {Date} [today] the day to judge expiry by (the device's, by default)
 * @returns {Promise<{ name: string, date: string, expires?: string } | null>}
 */
export async function checkCode(code, publicKey, subtle, today = new Date()) {
  const info = await readCode(code, publicKey, subtle);
  return info && !lapsed(info, today) ? info : null;
}

/**
 * Checks a code against each trusted key in turn (the main one, then any others, such as a second device
 * of the maker's), and gives the first match. Taking a key out of the list stops its codes working.
 * @param {string} code
 * @param {(JsonWebKey | null | undefined)[]} keys
 * @param {SubtleCrypto} subtle
 * @param {Date} [today] the day to judge expiry by (the device's, by default)
 * @returns {Promise<{ name: string, date: string, expires?: string } | null>}
 */
export async function checkCodeAny(code, keys, subtle, today = new Date()) {
  const info = await readCodeAny(code, keys, subtle);
  return info && !lapsed(info, today) ? info : null;
}

/**
 * The first trusted key's reading of a code, expired or not: for saying "this code ran out on ...".
 * @param {string} code
 * @param {(JsonWebKey | null | undefined)[]} keys
 * @param {SubtleCrypto} subtle
 * @returns {Promise<{ name: string, date: string, expires?: string } | null>}
 */
export async function readCodeAny(code, keys, subtle) {
  for (const k of keys) {
    if (!k) continue;
    const info = await readCode(code, k, subtle);
    if (info) return info;
  }
  return null;
}
