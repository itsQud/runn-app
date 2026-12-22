import { existsSync, readFileSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { saveIntegration } from './db.ts';

// Before accounts existed, connections lived in server/.data/store.json for a
// single anonymous runner. The Garmin
// connection is handed to the first runner who signs up.

const FILE = join(dirname(fileURLToPath(import.meta.url)), '.data', 'store.json');

interface LegacyStore {
  garmin?: { tokens: unknown; displayName: string; fullName?: string; connectedAt: string; mcpToken: string };
}

function readLegacy(): LegacyStore | undefined {
  // Tests run on an in-memory database and must never read or rename the real store file.
  if (process.env.RUNN_DB === ':memory:') return undefined;
  if (!existsSync(FILE)) return undefined;
  try {
    return JSON.parse(readFileSync(FILE, 'utf8')) as LegacyStore;
  } catch {
    return undefined;
  }
}

/** Gives the old single-user Garmin connection to this runner, then retires the file. */
export function claimLegacyConnections(runnerId: string) {
  const legacy = readLegacy();
  if (!legacy?.garmin) return;
  const { connectedAt, ...data } = legacy.garmin;
  saveIntegration(runnerId, 'garmin', data, connectedAt);
  renameSync(FILE, `${FILE}.migrated`);
}
