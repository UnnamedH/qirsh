/* The test-copy deploy script, with a stand-in for npx: interrupting it must not leave the private key behind. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

// Windows has no process groups to send Ctrl+C to from here.
test(
  'Ctrl+C during the deploy removes the temporary secrets file',
  { skip: process.platform === 'win32' },
  async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-check-'));
    const started = path.join(dir, 'started');
    fs.writeFileSync(path.join(dir, 'npx'), `#!/bin/sh\ntouch "${started}"\nsleep 30\n`, { mode: 0o755 });
    const keyFile = path.join(root, 'reminder-test.private.jwk');
    const hadKey = fs.existsSync(keyFile);
    const child = spawn(process.execPath, ['scripts/deploy-test.mjs'], {
      cwd: root,
      detached: true,
      stdio: 'ignore',
      env: { ...process.env, PATH: dir + path.delimiter + process.env.PATH, TMPDIR: dir },
    });
    try {
      const exit = new Promise((resolve) => child.on('exit', resolve));
      for (let i = 0; i < 100 && !fs.existsSync(started); i++) await sleep(50);
      process.kill(-child.pid, 'SIGINT');
      await exit;
      assert.deepEqual(
        fs.readdirSync(dir).filter((f) => f.startsWith('frata-test-')),
        [],
      );
    } finally {
      if (!hadKey) fs.rmSync(keyFile, { force: true });
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
);
