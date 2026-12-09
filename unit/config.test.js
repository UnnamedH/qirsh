/* A tripwire for the real js/config.js (the browser tests swap in a test key, so only this sees the real one):
   the build fails if the Plus key is missing, which would quietly make every paid feature free. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { webcrypto } from 'node:crypto';
import { EXTRA_UNLOCK_KEYS, UNLOCK_KEY } from '../js/config.js';

const ALG = { name: 'ECDSA', namedCurve: 'P-256' };

/** Fails unless `key` is a usable P-256 public key, with nothing of a private one on it. */
async function assertPublicKey(key, what) {
  assert.ok(
    key && typeof key === 'object',
    what +
      ' is missing or null: Plus would be offered to nobody and everything would be free. Run `npm run plus:setup`.',
  );
  assert.equal(key.kty, 'EC', what + ' kty');
  assert.equal(key.crv, 'P-256', what + ' crv');
  for (const f of ['x', 'y']) assert.ok(typeof key[f] === 'string' && key[f].length >= 40, what + ' ' + f);
  for (const f of ['d', 'p', 'q', 'k', 'dp', 'dq', 'qi'])
    assert.equal(key[f], undefined, what + ' has a private part (' + f + '): never commit that');
  // It has to be a point the browser will actually accept.
  await assert.doesNotReject(
    webcrypto.subtle.importKey('jwk', key, ALG, false, ['verify']),
    what + ' is not a valid key',
  );
}

test('UNLOCK_KEY is set, and is a public P-256 key', async () => {
  await assertPublicKey(UNLOCK_KEY, 'UNLOCK_KEY');
});

test('every extra trusted key is a public P-256 key too', async () => {
  assert.ok(Array.isArray(EXTRA_UNLOCK_KEYS));
  for (const [i, k] of EXTRA_UNLOCK_KEYS.entries()) await assertPublicKey(k, 'EXTRA_UNLOCK_KEYS[' + i + ']');
});
