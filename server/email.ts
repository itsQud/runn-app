// Email: the daily "your plan changed" note, sent over SMTP.
//
// Settings in the environment (/etc/runn.env on the server):
//   SMTP_HOST, SMTP_PORT (587), SMTP_USER, SMTP_PASS, MAIL_FROM ("Runn <labas@example.com>")
// Without SMTP_HOST nothing is sent; the daily update only logs that it skipped the email.
// Every email has a one-click link to turn these emails off (no sign-in needed).

import { randomBytes, timingSafeEqual } from 'node:crypto';
import nodemailer, { type Transporter } from 'nodemailer';
import type { User } from './auth.ts';
import { get, run } from './db.ts';
import { t } from './i18n.ts';

let transport: Transporter | null | undefined;
function mailer(): Transporter | null {
  if (transport !== undefined) return transport;
  const host = process.env.SMTP_HOST;
  if (!host) return (transport = null);
  const port = Number(process.env.SMTP_PORT ?? 587);
  transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? '' } : undefined,
  });
  return transport;
}

export const emailConfigured = () => Boolean(process.env.SMTP_HOST);

const appOrigin = () => process.env.APP_ORIGIN ?? 'http://localhost:5173';

/** Whether this user wants the plan emails (on unless they turned it off). */
export function wantsPlanEmails(userId: string): boolean {
  return Boolean(get<{ email_updates: number }>('SELECT email_updates FROM users WHERE id = ?', userId)?.email_updates);
}

export function setPlanEmails(userId: string, on: boolean) {
  run('UPDATE users SET email_updates = ? WHERE id = ?', on ? 1 : 0, userId);
}

/** A random token per user, for the "turn these emails off" link. */
function emailToken(userId: string): string {
  const row = get<{ email_token: string | null }>('SELECT email_token FROM users WHERE id = ?', userId);
  if (row?.email_token) return row.email_token;
  const token = randomBytes(18).toString('base64url');
  run('UPDATE users SET email_token = ? WHERE id = ?', token, userId);
  return token;
}

export function unsubscribeUrl(userId: string) {
  return `${appOrigin()}/api/email/unsubscribe?u=${encodeURIComponent(userId)}&t=${emailToken(userId)}`;
}

/** Turns the emails off when the link's token matches. */
export function unsubscribe(userId: string, token: string): boolean {
  const row = get<{ email_token: string | null }>('SELECT email_token FROM users WHERE id = ?', userId);
  if (!row?.email_token || row.email_token.length !== token.length) return false;
  if (!timingSafeEqual(Buffer.from(row.email_token), Buffer.from(token))) return false;
  setPlanEmails(userId, false);
  return true;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export interface PlanEmail {
  /** true: the Runn trainer already changed today's session; false: it suggests a change. */
  changed: boolean;
  headline: string;
  reason: string;
  /** "Intervals 8 km → Easy run 5 km", or similar. */
  change: string | null;
}

/** Sends the "your plan changed" email in the current language. Returns false when email isn't set up. */
/** Subject, plain text and HTML of the plan email, in the current language. */
export function planEmailContent(user: Pick<User, 'id' | 'name'>, mail: PlanEmail) {
  const subject = mail.changed ? t('Your plan for today changed') : t('The Runn trainer suggests a change for today');
  const open = `${appOrigin()}/#/`;
  const off = unsubscribeUrl(user.id);
  const first = user.name.split(' ')[0];
  const lines = [
    t('Hi {name},', { name: first }),
    '',
    mail.headline,
    ...(mail.change ? ['', mail.change] : []),
    '',
    mail.reason,
    '',
    `${mail.changed ? t('You can undo it in Runn:') : t('Accept or skip it in Runn:')} ${open}`,
    '',
    '—',
    `${t('Don’t want these emails? Turn them off:')} ${off}`,
  ];
  const html = `<!doctype html><html><body style="margin:0;background:#f6f4fb;font-family:Arial,Helvetica,sans-serif;color:#1c1b20">
<div style="max-width:520px;margin:0 auto;padding:24px">
  <div style="background:#ffffff;border-radius:16px;padding:24px">
    <p style="margin:0 0 4px;font-size:12px;font-weight:bold;letter-spacing:.12em;text-transform:uppercase;color:#673de6">${esc(t('Runn trainer'))}</p>
    <p style="margin:0 0 16px;font-size:14px">${esc(t('Hi {name},', { name: first }))}</p>
    <p style="margin:0 0 12px;font-size:18px;font-weight:bold;line-height:1.35">${esc(mail.headline)}</p>
    ${mail.change ? `<p style="margin:0 0 12px;font-size:14px;color:#48454e">${esc(mail.change)}</p>` : ''}
    <p style="margin:0 0 20px;font-size:14px;line-height:1.5;color:#48454e">${esc(mail.reason)}</p>
    <a href="${esc(open)}" style="display:inline-block;background:#673de6;color:#ffffff;text-decoration:none;font-weight:bold;font-size:14px;padding:12px 22px;border-radius:999px">${esc(t('Open Runn'))}</a>
  </div>
  <p style="margin:16px 0 0;font-size:12px;color:#79747e;text-align:center">${esc(t('Don’t want these emails?'))} <a href="${esc(off)}" style="color:#79747e">${esc(t('Turn them off'))}</a></p>
</div></body></html>`;
  return { subject, text: lines.join('\n'), html, unsubscribe: off };
}

/** Sends the "your plan changed" email in the current language. Returns false when email isn't set up. */
export async function sendPlanEmail(user: Pick<User, 'id' | 'email' | 'name'>, mail: PlanEmail): Promise<boolean> {
  const tr = mailer();
  if (!tr) return false;
  const c = planEmailContent(user, mail);
  await tr.sendMail({
    from: process.env.MAIL_FROM ?? process.env.SMTP_USER,
    to: user.email,
    subject: c.subject,
    text: c.text,
    html: c.html,
    headers: { 'List-Unsubscribe': `<${c.unsubscribe}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  });
  return true;
}

export interface NoticeEmail {
  subject: string;
  headline: string;
  lines: string[];
  /** App path after the origin, e.g. "/#/calendar". */
  path: string;
}

/** A short notice (plan requests between a runner and their trainer). Sent in the current language; false when email isn't set up. */
export async function sendNotice(user: Pick<User, 'id' | 'email' | 'name'>, mail: NoticeEmail): Promise<boolean> {
  const tr = mailer();
  if (!tr || !wantsPlanEmails(user.id)) return false;
  const open = `${appOrigin()}${mail.path}`;
  const off = unsubscribeUrl(user.id);
  const first = user.name.split(' ')[0];
  const text = [t('Hi {name},', { name: first }), '', mail.headline, '', ...mail.lines, '', `${t('Open Runn')}: ${open}`, '', '—', `${t('Don’t want these emails? Turn them off:')} ${off}`].join('\n');
  const html = `<!doctype html><html><body style="margin:0;background:#f6f4fb;font-family:Arial,Helvetica,sans-serif;color:#1c1b20">
<div style="max-width:520px;margin:0 auto;padding:24px">
  <div style="background:#ffffff;border-radius:16px;padding:24px">
    <p style="margin:0 0 16px;font-size:14px">${esc(t('Hi {name},', { name: first }))}</p>
    <p style="margin:0 0 12px;font-size:18px;font-weight:bold;line-height:1.35">${esc(mail.headline)}</p>
    ${mail.lines.map((l) => `<p style="margin:0 0 12px;font-size:14px;line-height:1.5;color:#48454e">${esc(l)}</p>`).join('')}
    <a href="${esc(open)}" style="display:inline-block;margin-top:8px;background:#673de6;color:#ffffff;text-decoration:none;font-weight:bold;font-size:14px;padding:12px 22px;border-radius:999px">${esc(t('Open Runn'))}</a>
  </div>
  <p style="margin:16px 0 0;font-size:12px;color:#79747e;text-align:center">${esc(t('Don’t want these emails?'))} <a href="${esc(off)}" style="color:#79747e">${esc(t('Turn them off'))}</a></p>
</div></body></html>`;
  await tr.sendMail({
    from: process.env.MAIL_FROM ?? process.env.SMTP_USER,
    to: user.email,
    subject: mail.subject,
    text,
    html,
    headers: { 'List-Unsubscribe': `<${off}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  });
  return true;
}
