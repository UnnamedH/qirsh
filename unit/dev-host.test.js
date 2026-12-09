/* Unit tests for the check that keeps the app's inspection hook off the real site. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isDevHost } from '../js/core/dev-host.js';

test('the developer’s own addresses are dev hosts', () => {
  for (const h of ['localhost', '127.0.0.1', '[::1]', '::1']) assert.equal(isDevHost(h), true, h);
});

test('the real site, its previews and look-alikes are not', () => {
  for (const h of [
    'frata.cc',
    'www.frata.cc',
    'frata.hrantelmayan.workers.dev',
    'feature-x-frata.hrantelmayan.workers.dev',
    'unnamedh.github.io',
    'localhost.evil.com',
    '127.0.0.1.evil.com',
    'evil-localhost',
    '',
  ])
    assert.equal(isDevHost(h), false, h);
});
