// Creating accounts, shared by email/password sign-up and Google/Apple sign-in.
import { hashPassword, newInviteCode, randomUUID, USER_COLUMNS, type User } from './auth.ts';
import { get, run } from './db.ts';
import { currentLang, type Lang } from './i18n.ts';
import { claimLegacyConnections } from './legacy.ts';
import { startOnAdaptivePlan } from './adaptivePlan.ts';

export interface NewAccount {
  name: string;
  email: string;
  role: 'runner' | 'trainer';
  password?: string; // omitted for Google/Apple accounts
  language?: Lang;
  googleSub?: string;
  appleSub?: string;
}

// Accounts created with Google/Apple have no password; this value can never match verifyPassword().
const NO_PASSWORD = 'oauth$none';

export function createAccount(a: NewAccount): User {
  const id = randomUUID();
  const isFirstRealRunner = a.role === 'runner' && !get("SELECT 1 FROM users WHERE role = 'runner' AND is_demo = 0");
  run(
    `INSERT INTO users (id, email, name, role, password_hash, invite_code, language, google_sub, apple_sub, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    a.email.toLowerCase(),
    a.name,
    a.role,
    a.password ? hashPassword(a.password) : NO_PASSWORD,
    a.role === 'trainer' ? newInviteCode() : null,
    a.language ?? currentLang(),
    a.googleSub ?? null,
    a.appleSub ?? null,
    new Date().toISOString(),
  );
  if (isFirstRealRunner) claimLegacyConnections(id);
  if (a.role === 'runner') startOnAdaptivePlan(id);
  return get<User>(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, id)!;
}
