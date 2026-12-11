import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('every expedition can be solved by following Ena\'s hints forward', () => {
  const script = fileURLToPath(new URL('./expedition-solver.mjs', import.meta.url));
  const out = execFileSync(process.execPath, ['--no-warnings', script], { encoding: 'utf8' });
  for (const id of ['drowned-temple', 'scribes-cave', 'watchers-hill']) assert.match(out, new RegExp(`${id}: SOLVED`));
});
