// The app's version (package.json, semver) and the git commit it runs from. Shown in Admin and
// logged on start, so it is clear which release is live. See docs/RELEASING.md.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function readVersion(): string {
  try {
    return String(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version ?? 'unknown');
  } catch {
    return 'unknown';
  }
}

// RUNN_COMMIT wins (hosts that deploy without a .git folder can set it); otherwise ask git.
function readCommit(): string | null {
  const fromEnv = process.env.RUNN_COMMIT?.trim();
  if (fromEnv) return fromEnv.slice(0, 12);
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() || null;
  } catch {
    return null;
  }
}

export const APP_VERSION = readVersion();
export const APP_COMMIT = readCommit();
export const STARTED_AT = new Date().toISOString();

export function versionInfo() {
  return { version: APP_VERSION, commit: APP_COMMIT, startedAt: STARTED_AT };
}

/** "0.1.0 (abc1234)" for logs. */
export function versionLabel(): string {
  return APP_COMMIT ? `${APP_VERSION} (${APP_COMMIT})` : APP_VERSION;
}
