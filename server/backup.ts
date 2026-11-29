// Daily copy of the database next to it (DATA_DIR/backups), newest 14 kept.
// VACUUM INTO writes a consistent snapshot while the app keeps running.
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR, db } from './db.ts';

const KEEP = 14;

export function backupNow(now = new Date()) {
  const dir = join(DATA_DIR, 'backups');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `runn-${now.toISOString().slice(0, 10)}.db`);
  rmSync(file, { force: true });
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  const old = readdirSync(dir).filter((f) => /^runn-\d{4}-\d{2}-\d{2}\.db$/.test(f)).sort().slice(0, -KEEP);
  for (const f of old) rmSync(join(dir, f), { force: true });
  return file;
}

export function startBackups() {
  if (process.env.RUNN_DB === ':memory:') return;
  const run = () => {
    try {
      backupNow();
    } catch (err) {
      console.error('[backup]', err instanceof Error ? err.message : err);
    }
  };
  setTimeout(run, 60_000).unref();
  setInterval(run, 24 * 3600_000).unref();
}
