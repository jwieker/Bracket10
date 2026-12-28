import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from 'vitest';

// Vitest rewrites imports, so a name a module doesn't export is only
// `undefined` there. Plain Node refuses to start. Load every module with Node.
test('every source module loads in plain Node', () => {
  const files = fs
    .readdirSync('src', { recursive: true })
    .filter((file) => file.endsWith('.js'))
    .map((file) => pathToFileURL(path.resolve('src', file)).href);

  const { status, stderr } = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `for (const file of ${JSON.stringify(files)}) await import(file);
       process.exit(0);`,
    ],
    { encoding: 'utf-8', timeout: 60000 },
  );

  expect(stderr).not.toContain('SyntaxError');
  expect(status).toBe(0);
}, 90000);
