/* Makes the key pair for Frata's reminder pushes. Run once with `node scripts/vapid-keys.mjs`; see docs/reminders-setup.md. */
import { webcrypto as crypto } from 'node:crypto';

const { publicKey, privateKey } = await crypto.subtle.generateKey(
  { name: 'ECDSA', namedCurve: 'P-256' },
  true,
  ['sign', 'verify'],
);
const raw = Buffer.from(await crypto.subtle.exportKey('raw', publicKey)).toString('base64url');
const jwk = await crypto.subtle.exportKey('jwk', privateKey);
console.log('VAPID_PUBLIC (goes in wrangler.jsonc "vars"):\n' + raw + '\n');
console.log(
  'VAPID_PRIVATE_JWK (secret: `npx wrangler secret put VAPID_PRIVATE_JWK`, paste this line; never commit it):\n' +
    JSON.stringify(jwk),
);
