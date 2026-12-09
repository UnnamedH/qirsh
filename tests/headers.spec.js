/* The security headers for frata.cc live in _headers. Nothing here serves them, so this checks the file itself
   and that it is let through to what Cloudflare publishes: without either, the site is open to clickjacking. */
import fs from 'node:fs';
import { test, expect } from '@playwright/test';

/** The headers set under `/*` in _headers, by name. */
function allFilesHeaders() {
  const lines = fs.readFileSync('_headers', 'utf8').split('\n');
  const out = {};
  let inAll = false;
  for (const line of lines) {
    if (/^\s*#/.test(line) || !line.trim()) continue;
    if (!/^\s/.test(line)) {
      inAll = line.trim() === '/*';
      continue;
    }
    if (inAll) {
      const i = line.indexOf(':');
      out[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
    }
  }
  return out;
}

test('_headers exists and sets the security headers for every file', () => {
  expect(fs.existsSync('_headers'), '_headers is missing').toBe(true);
  const h = allFilesHeaders();
  expect(h['strict-transport-security']).toMatch(/^max-age=\d{7,}$/);
  expect(h['x-frame-options']).toBe('DENY');
  expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['referrer-policy']).toBe('no-referrer');
});

test('_headers is let through by .assetsignore, so it is published', () => {
  const ignore = fs
    .readFileSync('.assetsignore', 'utf8')
    .split('\n')
    .map((l) => l.trim());
  expect(ignore).toContain('/*'); // everything at the top level is left out...
  expect(ignore, 'add !/_headers to .assetsignore').toContain('!/_headers'); // ...except this
});
