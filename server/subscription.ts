// Runn trainer subscription. No longer offered: it is off unless RUNN_TRAINER=1, and the app has no screens for it.
// Stripe webhooks and canceling keep working, so an old subscription can still be ended.
// It was 8.90 € a month, on top of (or instead of) a personal trainer.
// Payments go through Stripe Checkout when STRIPE_SECRET_KEY and STRIPE_PRICE_ID are set.
// Without Stripe, a development server offers a test switch so the features can be tried;
// in production it refuses until payments are configured.

import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { HttpError, type User } from './auth.ts';
import { get, run } from './db.ts';
import { t } from './i18n.ts';

export const RUNN_TRAINER_PRICE_EUR = 8.9;
/** Every new runner gets the Runn trainer free for this many days, once. */
export const TRIAL_DAYS = 30;

export type SubscriptionStatus = 'active' | 'trialing' | 'past_due' | 'canceled' | 'incomplete';

interface Row {
  status: SubscriptionStatus;
  current_period_end: string | null;
  cancel_at_period_end: number;
  provider: 'stripe' | 'test' | 'admin' | 'trial';
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
}

export type BillingMode = 'stripe' | 'test' | 'off';

export function billingMode(): BillingMode {
  if (process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_ID) return 'stripe';
  return process.env.NODE_ENV === 'production' ? 'off' : 'test';
}

const subRow = (userId: string) =>
  get<Row>('SELECT status, current_period_end, cancel_at_period_end, provider, stripe_customer_id, stripe_subscription_id FROM subscriptions WHERE user_id = ?', userId);

/** The Runn trainer was removed from the app; nobody has it and nobody can start it. */
export const runnTrainerOffered = () => process.env.RUNN_TRAINER === '1';
function requireOffered() {
  if (!runnTrainerOffered()) throw new HttpError(410, t('The Runn trainer is no longer offered.'));
}

/** Someone whose Stripe subscription still renews, so they can be shown how to end it. */
export function stillPaying(userId: string): boolean {
  const s = subRow(userId);
  return Boolean(s && s.provider === 'stripe' && !s.cancel_at_period_end && ['active', 'trialing', 'past_due'].includes(s.status));
}

/** While Runn is being tested, every runner (demo accounts too) gets the Runn trainer free: RUNN_TRAINER_FREE=1. */
export const trainerFreeForAll = () => process.env.RUNN_TRAINER_FREE === '1';

/** The runner chose to leave the Runn trainer: it stays off, even while it's free for everyone. */
export function leftRunnTrainer(userId: string): boolean {
  return Boolean(get<{ runn_trainer_off: number }>('SELECT runn_trainer_off FROM users WHERE id = ?', userId)?.runn_trainer_off);
}

/** Does this runner have the Runn trainer right now? Demo runners always do (unless they left it). */
export function hasRunnTrainer(user: Pick<User, 'id' | 'role' | 'is_demo'>): boolean {
  if (!runnTrainerOffered() || user.role !== 'runner') return false;
  if (leftRunnTrainer(user.id)) return false;
  if (trainerFreeForAll()) return true;
  // Demo accounts have a public password: on a public server they'd spend our Anthropic credit,
  // so they get the Runn trainer only in development or when RUNN_DEMO_TRAINER=1.
  if (user.is_demo) return process.env.NODE_ENV !== 'production' || process.env.RUNN_DEMO_TRAINER === '1';
  const s = subRow(user.id);
  if (!s) return false;
  // Free first month: active until it runs out.
  if (s.provider === 'trial') return s.status === 'trialing' && Boolean(s.current_period_end && Date.parse(s.current_period_end) > Date.now());
  // Given by an admin: active until the date the admin set (or open-ended).
  if (s.provider === 'admin') return s.status === 'active' && (!s.current_period_end || Date.parse(s.current_period_end) > Date.now());
  if (s.status === 'active' || s.status === 'trialing') return true;
  // Canceled or failed payment: keep access until the paid period ends.
  return Boolean(s.current_period_end && Date.parse(s.current_period_end) > Date.now() && s.status !== 'incomplete');
}

export function subscriptionInfo(user: User) {
  const s = subRow(user.id);
  const auto = get<{ auto_mode: number }>('SELECT auto_mode FROM users WHERE id = ?', user.id)?.auto_mode ?? 0;
  const paid = s && (s.status === 'active' || s.status === 'trialing');
  const left = user.role === 'runner' && leftRunnTrainer(user.id);
  if (left) {
    return { active: false, left: true, status: null, renewsOn: null, endsOn: null, trialAvailable: false, provider: null, autoMode: false, priceEur: RUNN_TRAINER_PRICE_EUR, billing: billingMode() };
  }
  if (user.role === 'runner' && runnTrainerOffered() && trainerFreeForAll() && !paid) {
    return { active: true, left: false, status: 'active' as const, renewsOn: null, endsOn: null, trialAvailable: false, provider: 'beta' as const, autoMode: Boolean(auto), priceEur: RUNN_TRAINER_PRICE_EUR, billing: billingMode() };
  }
  return {
    active: hasRunnTrainer(user),
    left: false,
    status: user.is_demo && hasRunnTrainer(user) ? ('active' as const) : (s?.status ?? null),
    renewsOn: s && s.provider !== 'admin' && !s.cancel_at_period_end && s.status === 'active' ? s.current_period_end : null,
    trialAvailable: trialAvailable(user),
    endsOn: s && (s.provider === 'admin' || s.provider === 'trial' || s.cancel_at_period_end || s.status === 'canceled') ? s.current_period_end : null,
    provider: user.is_demo && hasRunnTrainer(user) ? ('demo' as const) : (s?.provider ?? null),
    autoMode: Boolean(auto),
    priceEur: RUNN_TRAINER_PRICE_EUR,
    billing: billingMode(),
  };
}

export function requireRunnTrainer(user: User) {
  if (!hasRunnTrainer(user)) throw new HttpError(402, t('This needs the Runn trainer subscription ({price} € a month).', { price: '8,90' }));
}

function upsert(userId: string, fields: Partial<Row>) {
  const now = new Date().toISOString();
  const current = subRow(userId);
  const next = { status: 'incomplete', current_period_end: null, cancel_at_period_end: 0, provider: 'stripe', stripe_customer_id: null, stripe_subscription_id: null, ...current, ...fields } as Row;
  run(
    `INSERT INTO subscriptions (user_id, status, current_period_end, cancel_at_period_end, provider, stripe_customer_id, stripe_subscription_id, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET status = excluded.status, current_period_end = excluded.current_period_end,
       cancel_at_period_end = excluded.cancel_at_period_end, provider = excluded.provider, stripe_customer_id = excluded.stripe_customer_id,
       stripe_subscription_id = excluded.stripe_subscription_id, updated_at = excluded.updated_at`,
    userId,
    next.status,
    next.current_period_end,
    next.cancel_at_period_end,
    next.provider,
    next.stripe_customer_id,
    next.stripe_subscription_id,
    now,
  );
}

// ---------- Test mode (development only) ----------

export function startTestSubscription(user: User) {
  requireOffered();
  if (billingMode() !== 'test') throw new HttpError(400, t('Test subscriptions are only available on a development server.'));
  const end = new Date(Date.now() + 30 * 86400_000).toISOString();
  rejoinRunnTrainer(user.id);
  upsert(user.id, { status: 'active', current_period_end: end, cancel_at_period_end: 0, provider: 'test' });
  recordPurchase(user.id, RUNN_TRAINER_PRICE_EUR, 'test');
}

export function cancelTestSubscription(user: User) {
  run("UPDATE subscriptions SET status = 'canceled', current_period_end = ?, cancel_at_period_end = 1, updated_at = ? WHERE user_id = ? AND provider = 'test'", new Date().toISOString(), new Date().toISOString(), user.id);
}

// ---------- Stripe ----------

async function stripe<T>(path: string, params: Record<string, string>): Promise<T> {
  const res = await fetch(`https://api.stripe.com/v1${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  });
  const body = (await res.json()) as T & { error?: { message?: string } };
  if (!res.ok) {
    console.error('[stripe]', res.status, body.error?.message);
    throw new HttpError(502, t('The payment service is not available right now. Try again later.'));
  }
  return body;
}

/** A Stripe Checkout page for the monthly subscription. Returns the URL to send the runner to. */
export async function checkoutUrl(user: User, appOrigin: string): Promise<string> {
  requireOffered();
  if (billingMode() !== 'stripe') throw new HttpError(503, t('Payments are not set up on this server yet.'));
  const existing = subRow(user.id);
  const params: Record<string, string> = {
    mode: 'subscription',
    'line_items[0][price]': process.env.STRIPE_PRICE_ID!,
    'line_items[0][quantity]': '1',
    client_reference_id: user.id,
    'subscription_data[metadata][user_id]': user.id,
    success_url: `${appOrigin}/#/settings/coach?subscribed=1`,
    cancel_url: `${appOrigin}/#/settings/coach`,
    locale: user.language === 'lt' ? 'lt' : 'en',
  };
  if (existing?.stripe_customer_id) params.customer = existing.stripe_customer_id;
  else params.customer_email = user.email;
  const session = await stripe<{ url: string }>('/checkout/sessions', params);
  return session.url;
}

/** Stripe's own page where the runner cancels or changes the card. */
export async function billingPortalUrl(user: User, appOrigin: string): Promise<string> {
  const s = subRow(user.id);
  if (billingMode() !== 'stripe' || !s?.stripe_customer_id) throw new HttpError(400, t('There is no payment account to manage.'));
  const session = await stripe<{ url: string }>('/billing_portal/sessions', { customer: s.stripe_customer_id, return_url: `${appOrigin}/#/settings/coach` });
  return session.url;
}

/** Verifies the Stripe-Signature header (HMAC-SHA256 over "timestamp.payload"), 5 minute tolerance. */
export function verifyStripeSignature(payload: Buffer, header: string | undefined, secret: string, now = Date.now()): boolean {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=') as [string, string]).filter((p) => p.length === 2 && p[0] !== 'v1'));
  const signatures = header
    .split(',')
    .filter((p) => p.startsWith('v1='))
    .map((p) => p.slice(3));
  const ts = Number(parts.t);
  if (!ts || !signatures.length || Math.abs(now / 1000 - ts) > 300) return false;
  const expected = createHmac('sha256', secret).update(`${ts}.`).update(payload).digest();
  return signatures.some((sig) => {
    const given = Buffer.from(sig, 'hex');
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

interface StripeSubscription {
  id: string;
  customer: string;
  status: string;
  cancel_at_period_end?: boolean;
  current_period_end?: number;
  items?: { data?: { current_period_end?: number }[] };
  metadata?: { user_id?: string };
}

const STATUS: Record<string, SubscriptionStatus> = { active: 'active', trialing: 'trialing', past_due: 'past_due', unpaid: 'past_due', canceled: 'canceled', incomplete: 'incomplete', incomplete_expired: 'canceled' };

/** Applies a Stripe webhook event. Returns true when it changed a subscription. */
export function handleStripeEvent(event: { type: string; data: { object: Record<string, unknown> } }): boolean {
  const obj = event.data.object;
  if (event.type === 'checkout.session.completed') {
    const userId = obj.client_reference_id as string | undefined;
    if (!userId || !get('SELECT 1 FROM users WHERE id = ?', userId)) return false;
    rejoinRunnTrainer(userId); // paying again means they want it back
    upsert(userId, {
      provider: 'stripe',
      status: 'active',
      stripe_customer_id: (obj.customer as string) ?? null,
      stripe_subscription_id: (obj.subscription as string) ?? null,
      current_period_end: new Date(Date.now() + 31 * 86400_000).toISOString(),
    });
    const total = Number(obj.amount_total);
    recordPurchase(userId, Number.isFinite(total) && total > 0 ? total / 100 : RUNN_TRAINER_PRICE_EUR, 'stripe');
    return true;
  }
  if (event.type.startsWith('customer.subscription.')) {
    const sub = obj as unknown as StripeSubscription;
    const userId =
      sub.metadata?.user_id ?? get<{ user_id: string }>('SELECT user_id FROM subscriptions WHERE stripe_subscription_id = ? OR stripe_customer_id = ?', sub.id, sub.customer)?.user_id;
    if (!userId) return false;
    const end = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end;
    upsert(userId, {
      provider: 'stripe',
      status: event.type === 'customer.subscription.deleted' ? 'canceled' : (STATUS[sub.status] ?? 'incomplete'),
      cancel_at_period_end: sub.cancel_at_period_end ? 1 : 0,
      current_period_end: end ? new Date(end * 1000).toISOString() : null,
      stripe_customer_id: sub.customer,
      stripe_subscription_id: sub.id,
    });
    return true;
  }
  return false;
}

// ---------- Admin ----------

/** An admin turns the Runn trainer on (until a date, or open-ended) or off for a runner. */
export function adminSetRunnTrainer(userId: string, active: boolean, until: string | null) {
  if (active) requireOffered();
  const now = new Date().toISOString();
  if (active) rejoinRunnTrainer(userId);
  if (active) upsert(userId, { status: 'active', provider: 'admin', cancel_at_period_end: 0, current_period_end: until ? new Date(`${until}T23:59:59`).toISOString() : null });
  else upsert(userId, { status: 'canceled', provider: 'admin', cancel_at_period_end: 1, current_period_end: now });
}

/** A paid checkout, for the admin's purchase statistics. */
export function recordPurchase(userId: string | null, amountEur: number, provider: string) {
  run('INSERT INTO purchases (id, user_id, amount_eur, provider, created_at) VALUES (?, ?, ?, ?, ?)', randomUUID(), userId, amountEur, provider, new Date().toISOString());
}

// ---------- Free first month ----------

/** A runner who never had the Runn trainer in any form can start the free month. */
export function trialAvailable(user: Pick<User, 'id' | 'role' | 'is_demo'>): boolean {
  return runnTrainerOffered() && user.role === 'runner' && !user.is_demo && !subRow(user.id) && !leftRunnTrainer(user.id);
}

// ---------- Leaving the Runn trainer (and coming back) ----------

/**
 * The runner leaves the Runn trainer: from now on no insights, no daily advice, no Auto mode and no
 * plans from it. Their personal trainer's plan (if any) and their Garmin/Strava data stay. With
 * `clearPlan` (only for runners without a personal trainer), the plan from tomorrow on is removed,
 * since the Runn trainer wrote it. A paid subscription still has to be canceled with Stripe.
 */
export function leaveRunnTrainer(user: Pick<User, 'id' | 'coach_id'>, opts: { clearPlan: boolean; today: string }): { removed: number } {
  run('UPDATE users SET runn_trainer_off = 1, auto_mode = 0, ai_coach = 0 WHERE id = ?', user.id);
  // A free month or a test subscription ends now; it isn't meant to be paused.
  run("UPDATE subscriptions SET status = 'canceled', current_period_end = ?, updated_at = ? WHERE user_id = ? AND provider IN ('trial', 'test')", new Date().toISOString(), new Date().toISOString(), user.id);
  let removed = 0;
  if (opts.clearPlan && !user.coach_id) {
    removed = get<{ n: number }>('SELECT COUNT(*) AS n FROM workouts WHERE runner_id = ? AND date > ?', user.id, opts.today)?.n ?? 0;
    run('DELETE FROM workouts WHERE runner_id = ? AND date > ?', user.id, opts.today);
  }
  return { removed };
}

/** Back to the Runn trainer: on again while it's free for everyone or still paid; otherwise it can be bought again. */
export function rejoinRunnTrainer(userId: string) {
  run('UPDATE users SET runn_trainer_off = 0 WHERE id = ?', userId);
}

export function startTrial(user: User) {
  if (!trialAvailable(user)) throw new HttpError(409, t('The free month has already been used.'));
  rejoinRunnTrainer(user.id);
  upsert(user.id, { status: 'trialing', provider: 'trial', cancel_at_period_end: 0, current_period_end: new Date(Date.now() + TRIAL_DAYS * 86400_000).toISOString() });
}
