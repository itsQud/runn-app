import { existsSync, readFileSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getSetting, saveIntegration, setSetting } from './db.ts';

// Before accounts existed, connections lived in server/.data/store.json for a
// single anonymous runner. Strava app keys move to app settings right away;
// the Garmin/Strava connection is handed to the first runner who signs up.

const FILE = join(dirname(fileURLToPath(import.meta.url)), '.data', 'store.json');

interface LegacyStore {
  garmin?: { tokens: unknown; displayName: string; fullName?: string; connectedAt: string; mcpToken: string };
  strava?: { accessToken: string; refreshToken: string; expiresAt: number; athlete: unknown; connectedAt: string };
  stravaApp?: { clientId: string; clientSecret: string };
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

export function migrateLegacyAppSettings() {
  const legacy = readLegacy();
  if (legacy?.stravaApp && !getSetting('stravaApp')) setSetting('stravaApp', legacy.stravaApp);
}

/** Gives the old single-user connections to this runner, then retires the file. */
export function claimLegacyConnections(runnerId: string) {
  const legacy = readLegacy();
  if (!legacy || (!legacy.garmin && !legacy.strava)) return;
  if (legacy.garmin) {
    const { connectedAt, ...data } = legacy.garmin;
    saveIntegration(runnerId, 'garmin', data, connectedAt);
  }
  if (legacy.strava) {
    const { connectedAt, ...data } = legacy.strava;
    saveIntegration(runnerId, 'strava', data, connectedAt);
  }
  renameSync(FILE, `${FILE}.migrated`);
}
