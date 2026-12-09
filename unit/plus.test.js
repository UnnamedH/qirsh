/* Unit tests for Frata Plus codes: made with a private key, checked with only the public one. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { webcrypto } from 'node:crypto';
import {
  CODE_PREFIX,
  checkCode,
  checkCodeAny,
  lapsed,
  readCode,
  readCodeAny,
  splitCode,
} from '../js/core/plus.js';

const { subtle } = webcrypto;
const ALG = { name: 'ECDSA', namedCurve: 'P-256' };
const b64 = (x) => Buffer.from(x).toString('base64url');

async function keys() {
  const pair = await subtle.generateKey(ALG, true, ['sign', 'verify']);
  const pub = await subtle.exportKey('jwk', pair.publicKey);
  return { priv: pair.privateKey, pub: { kty: pub.kty, crv: pub.crv, x: pub.x, y: pub.y } };
}
async function sign(priv, data) {
  const payload = b64(JSON.stringify(data));
  const sig = await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, priv, new TextEncoder().encode(payload));
  return CODE_PREFIX + payload + '.' + b64(sig);
}

test('a genuine code gives back who it was made for', async () => {
  const k = await keys();
  const code = await sign(k.priv, { n: 'Rita Ö.', d: '2026-11-25' });
  assert.deepEqual(await checkCode(code, k.pub, subtle), { name: 'Rita Ö.', date: '2026-11-25' });
  // Spaces and line breaks from a chat app don't matter.
  const pasted = ' ' + code.slice(0, 20) + '\n' + code.slice(20) + ' ';
  assert.ok(await checkCode(pasted, k.pub, subtle));
});

test('other keys, changed payloads and broken codes are refused without throwing', async () => {
  const k = await keys();
  const other = await keys();
  const code = await sign(k.priv, { n: 'Rita', d: '2026-11-25' });
  const [, sig] = code.slice(CODE_PREFIX.length).split('.');
  const renamed = CODE_PREFIX + b64(JSON.stringify({ n: 'Sam', d: '2026-11-25' })) + '.' + sig;
  for (const bad of [
    await sign(other.priv, { n: 'Rita', d: '2026-11-25' }),
    renamed,
    code.slice(0, -3),
    code + '.x',
    code.replace(CODE_PREFIX, 'FRATA2-'),
    'FRATA1-%%%.###',
    '',
    null,
  ])
    assert.equal(await checkCode(bad, k.pub, subtle), null);
  assert.equal(await checkCode(code, null, subtle), null, 'no key, nothing unlocks');
  assert.equal(await checkCode(code, { kty: 'EC' }, subtle), null, 'a broken key is not an error');
});

test('a signed payload that is not what the app expects still reads safely', async () => {
  const k = await keys();
  assert.deepEqual(await checkCode(await sign(k.priv, { n: 5 }), k.pub, subtle), { name: '', date: '' });
  const long = await sign(k.priv, { n: 'x'.repeat(200), d: '2026-11-25T10:00' });
  assert.deepEqual(await checkCode(long, k.pub, subtle), { name: 'x'.repeat(60), date: '2026-11-25' });
});

test('splitCode', () => {
  assert.deepEqual(splitCode('FRATA1-ab_c.d-e'), { payload: 'ab_c', sig: 'd-e' });
  assert.equal(splitCode('FRATA1-abc'), null);
  assert.equal(splitCode('frata1-a.b'), null);
});

test('a second trusted key works too, and taking it out revokes its codes', async () => {
  const main = await keys();
  const phone = await keys();
  const stranger = await keys();
  const code = await sign(phone.priv, { n: 'Rita', d: '2026-11-28' });
  assert.equal((await checkCodeAny(code, [main.pub, phone.pub], subtle)).name, 'Rita');
  assert.equal(await checkCodeAny(code, [main.pub], subtle), null, 'not trusted until it is listed');
  assert.equal(await checkCodeAny(code, [main.pub, null, undefined, stranger.pub], subtle), null);
  assert.ok(await checkCodeAny(await sign(main.priv, { n: 'Sam', d: '' }), [main.pub, phone.pub], subtle));
  assert.equal(await checkCodeAny(code, [], subtle), null);
});

/* A code may end: `e` is the last day it works. Codes with no `e` (all the early ones) work for good. */
const on = (y, m, d) => new Date(y, m - 1, d, 15, 30); // a day, in the afternoon, local time

test('a code with no end day works for good, as it always did', async () => {
  const k = await keys();
  const code = await sign(k.priv, { n: 'Rita', d: '2026-11-25' });
  assert.deepEqual(await checkCode(code, k.pub, subtle, on(2099, 1, 1)), {
    name: 'Rita',
    date: '2026-11-25',
  });
});

test('a code works through its last day and not after', async () => {
  const k = await keys();
  const code = await sign(k.priv, { n: 'Rita', d: '2026-12-01', e: '2026-12-15' });
  assert.equal((await checkCode(code, k.pub, subtle, on(2026, 12, 1))).expires, '2026-12-15');
  assert.ok(await checkCode(code, k.pub, subtle, on(2026, 12, 15)), 'the last day still works');
  assert.equal((await checkCode(code, k.pub, subtle, new Date(2026, 11, 15, 23, 59, 59))) !== null, true);
  assert.equal(await checkCode(code, k.pub, subtle, on(2026, 12, 16)), null, 'the day after does not');
  assert.equal(await checkCodeAny(code, [k.pub], subtle, on(2027, 6, 1)), null);
  assert.ok(await checkCodeAny(code, [k.pub], subtle, on(2026, 12, 10)));
});

test('an ended code can still be read, to say when it ended', async () => {
  const k = await keys();
  const code = await sign(k.priv, { n: 'Rita', d: '2026-01-01', e: '2026-02-01' });
  const info = await readCode(code, k.pub, subtle);
  assert.deepEqual(info, { name: 'Rita', date: '2026-01-01', expires: '2026-02-01' });
  assert.equal(lapsed(info, on(2026, 2, 1)), false);
  assert.equal(lapsed(info, on(2026, 2, 2)), true);
  assert.equal(lapsed({ name: '', date: '' }, on(2099, 1, 1)), false);
  assert.deepEqual(await readCodeAny(code, [null, k.pub], subtle), info);
  // A code from a key nobody trusts is not read at all, ended or not.
  const other = await keys();
  assert.equal(await readCodeAny(code, [other.pub], subtle), null);
});

test('a broken end day is refused, since the maker never makes one', async () => {
  const k = await keys();
  for (const e of ['soon', 20261215, '2026-13-01', '2026-02-30', '2026-1-5', '', null, ['2026-12-15']]) {
    const code = await sign(k.priv, { n: 'Rita', d: '2026-12-01', e });
    assert.equal(await checkCode(code, k.pub, subtle, on(2026, 12, 2)), null, JSON.stringify(e));
    assert.equal(await readCode(code, k.pub, subtle), null, JSON.stringify(e));
  }
});

test('the end day is judged by the local date, and changing the end day breaks the signature', async () => {
  const k = await keys();
  const code = await sign(k.priv, { n: 'Rita', d: '2026-12-01', e: '2026-12-15' });
  // Late in the evening of the 15th it is still the 15th here, whatever it is in UTC.
  assert.ok(await checkCode(code, k.pub, subtle, new Date(2026, 11, 15, 23, 59)));
  assert.equal(await checkCode(code, k.pub, subtle, new Date(2026, 11, 16, 0, 1)), null);
  // Stretching it by editing the code does not work.
  const [, sig] = code.slice(CODE_PREFIX.length).split('.');
  const stretched =
    CODE_PREFIX + b64(JSON.stringify({ n: 'Rita', d: '2026-12-01', e: '2099-12-31' })) + '.' + sig;
  assert.equal(await checkCode(stretched, k.pub, subtle, on(2026, 12, 2)), null);
});
