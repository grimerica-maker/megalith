// A copy of the database once a day, kept for a week, beside the database file in backups/.
// VACUUM INTO writes a clean, consistent copy even while the game is running.
import { mkdirSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export function backupNow(db, dbFile, now = new Date(), keep = 7) {
  if (!dbFile || dbFile === ':memory:') return null;
  const dir = join(dirname(resolve(dbFile)), 'backups');
  mkdirSync(dir, { recursive: true });
  const name = `megalith-${now.toISOString().slice(0, 10)}.db`;
  const file = join(dir, name);
  if (!existsSync(file)) db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  const old = readdirSync(dir).filter((f) => /^megalith-\d{4}-\d{2}-\d{2}\.db$/.test(f)).sort().reverse().slice(keep);
  for (const f of old) rmSync(join(dir, f), { force: true });
  return file;
}
