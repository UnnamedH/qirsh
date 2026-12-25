/* Deploys the reminder test copy (wrangler.test.jsonc) in one go: `node scripts/deploy-test.mjs`. */
import { spawnSync } from 'node:child_process';
import { webcrypto as crypto } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));

// Kept between runs (and ignored by git): a new pair would cut off phones already signed up to the test copy.
const KEY_FILE = 'reminder-test.private.jwk';
let keys;
if (fs.existsSync(KEY_FILE)) keys = JSON.parse(fs.readFileSync(KEY_FILE, 'utf8'));
else {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  keys = {
    publicKey: Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('base64url'),
    privateJwk: await crypto.subtle.exportKey('jwk', pair.privateKey),
  };
  fs.writeFileSync(KEY_FILE, JSON.stringify(keys), { mode: 0o600 });
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'frata-test-'));
const secrets = path.join(dir, 'secrets.json');
fs.writeFileSync(secrets, JSON.stringify({ VAPID_PRIVATE_JWK: JSON.stringify(keys.privateJwk) }));
// Without this, Ctrl+C would end the script before the secrets file below is removed.
process.on('SIGINT', () => {});
console.log(
  'Getting Cloudflare’s tool, Wrangler. The first time it is a download of about 250 MB and can take several minutes.\n' +
    'A sign-in page opens in your browser if this computer isn’t signed in to Cloudflare yet.',
);
let status = 1;
try {
  // One command string through the shell, so `npx` is found on Windows too. --prefer-online: an old cached
  // package list makes npm report that a Wrangler version doesn't exist (ETARGET). The version is exact and not
  // the very newest, which a computer's package list may not know about yet.
  const command = `npx --prefer-online --loglevel=http --yes wrangler@4.176.2 deploy -c wrangler.test.jsonc --var VAPID_PUBLIC:${keys.publicKey} --secrets-file "${secrets}"`;
  status = spawnSync(command, { shell: true, stdio: 'inherit' }).status ?? 1;
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
process.exit(status);
