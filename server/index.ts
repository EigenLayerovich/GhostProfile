import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { getPlanDefinition, PLAN_LIST, type PlanId } from '../src/shared/plans';
import {
  signJwt,
  verifyJwt,
  verifyLemonSqueezySignature,
  verifyStripeSignature,
} from './auth-crypto';
import { SaaSDatabase } from './server-db';

const PORT = Number(process.env.PORT || 4000);
const HOST = process.env.HOST || '127.0.0.1';
const DEFAULT_JWT_SECRET = 'ghostprofile-dev-jwt-secret-change-in-prod';
const DEFAULT_ADMIN_KEY = 'ghostprofile-admin-dev-key';
const JWT_SECRET = process.env.JWT_SECRET || DEFAULT_JWT_SECRET;
const ADMIN_API_KEY = process.env.ADMIN_API_KEY || DEFAULT_ADMIN_KEY;
const DB_PATH =
  process.env.SAAS_DB_PATH || path.resolve(process.cwd(), 'server', 'data', 'ghostprofile-saas.db');
const BILLING_DEMO_MODE =
  process.env.BILLING_DEMO_MODE !== 'false' && !process.env.STRIPE_SECRET_KEY;

// Fail-fast security check in production mode so default dev secrets can never ship live
if (process.env.NODE_ENV === 'production' || process.env.BILLING_DEMO_MODE === 'false') {
  if (JWT_SECRET === DEFAULT_JWT_SECRET || JWT_SECRET.length < 32) {
    console.error('[SECURITY] Refusing to start in production with weak/default JWT_SECRET (min 32 chars).');
    process.exit(1);
  }
  if (ADMIN_API_KEY === DEFAULT_ADMIN_KEY || ADMIN_API_KEY.length < 16) {
    console.error('[SECURITY] Refusing to start in production with weak/default ADMIN_API_KEY (min 16 chars).');
    process.exit(1);
  }
}

// Sliding-window brute-force rate limiter for auth & license endpoints
const RATE_LIMIT_MAX = Number(process.env.AUTH_RATE_LIMIT_MAX || 20);
const RATE_LIMIT_WINDOW_MS = Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS || 60000);
const rateBuckets = new Map<string, number[]>();

function isRateLimited(req: http.IncomingMessage, bucketKey: string): { limited: boolean; retryAfterSec: number } {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown')
    .split(',')[0]
    .trim();
  const key = `${bucketKey}:${ip}`;
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const recent = (rateBuckets.get(key) || []).filter((ts) => ts > cutoff);
  if (recent.length >= RATE_LIMIT_MAX) {
    const oldest = recent[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000));
    rateBuckets.set(key, recent);
    return { limited: true, retryAfterSec };
  }
  recent.push(now);
  rateBuckets.set(key, recent);
  return { limited: false, retryAfterSec: 0 };
}

const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || '';
const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || '';
const APP_PUBLIC_URL = process.env.APP_PUBLIC_URL || `http://${HOST}:${PORT}`;

const STRIPE_PRICES: Partial<Record<PlanId, string>> = {
  starter: process.env.STRIPE_PRICE_STARTER,
  pro: process.env.STRIPE_PRICE_PRO,
  agency: process.env.STRIPE_PRICE_AGENCY,
};

const LEMONSQUEEZY_WEBHOOK_SECRET = process.env.LEMONSQUEEZY_WEBHOOK_SECRET || '';
const LEMONSQUEEZY_CHECKOUTS: Partial<Record<PlanId, string>> = {
  starter: process.env.LEMONSQUEEZY_CHECKOUT_STARTER,
  pro: process.env.LEMONSQUEEZY_CHECKOUT_PRO,
  agency: process.env.LEMONSQUEEZY_CHECKOUT_AGENCY,
};

const db = new SaaSDatabase(DB_PATH, BILLING_DEMO_MODE);

function readRawBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res: http.ServerResponse, status: number, body: unknown, extraHeaders?: Record<string, string>): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Key',
    ...(extraHeaders || {}),
  });
  res.end(JSON.stringify(body, null, 2));
}

function createStripeCheckoutSession(params: {
  priceId: string;
  userId: string;
  email: string;
  planId: PlanId;
}): Promise<{ url: string }> {
  return new Promise((resolve, reject) => {
    const form = new URLSearchParams({
      mode: 'subscription',
      'line_items[0][price]': params.priceId,
      'line_items[0][quantity]': '1',
      customer_email: params.email,
      client_reference_id: params.userId,
      'metadata[user_id]': params.userId,
      'metadata[plan_id]': params.planId,
      success_url: `${APP_PUBLIC_URL}/billing/success?plan=${params.planId}`,
      cancel_url: `${APP_PUBLIC_URL}/billing/cancel`,
    });

    const payload = form.toString();
    const req = https.request(
      {
        hostname: 'api.stripe.com',
        path: '/v1/checkout/sessions',
        method: 'POST',
        headers: {
          Authorization: `Bearer ${STRIPE_SECRET_KEY}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(payload),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          try {
            const json = JSON.parse(text) as { url?: string; error?: { message?: string } };
            if ((res.statusCode || 500) >= 400 || !json.url) {
              return reject(new Error(json.error?.message || `Stripe error HTTP ${res.statusCode}`));
            }
            resolve({ url: json.url });
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

function extractBearerUser(req: http.IncomingMessage) {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return null;
  const payload = verifyJwt(auth.slice(7).trim(), JWT_SECRET);
  if (!payload) return null;
  return db.getUserById(payload.sub);
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Key',
    });
    return res.end();
  }

  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  const pathname = url.pathname;

  try {
    // Health & Plans
    if (pathname === '/health' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, service: 'ghostprofile-saas', billingDemoMode: BILLING_DEMO_MODE });
    }

    if (pathname === '/api/plans' && req.method === 'GET') {
      return sendJson(res, 200, { plans: PLAN_LIST, billingDemoMode: BILLING_DEMO_MODE });
    }

    // Simple HTML return pages after Stripe/LemonSqueezy Checkout
    if (pathname === '/billing/success') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(
        `<html><body style="background:#0b0e14;color:#e2e8f0;font-family:sans-serif;text-align:center;padding:80px">
         <h1 style="color:#34d399">Subscription Activated!</h1>
         <p>You can close this tab and click <b>Refresh Plan</b> in GhostProfile Desktop.</p>
         </body></html>`
      );
    }

    // Auth: Register (rate-limited)
    if (pathname === '/api/auth/register' && req.method === 'POST') {
      const rl = isRateLimited(req, 'register');
      if (rl.limited) {
        return sendJson(
          res,
          429,
          { error: `Too many registration attempts. Try again in ${rl.retryAfterSec}s.` },
          { 'Retry-After': String(rl.retryAfterSec) }
        );
      }
      const body = JSON.parse((await readRawBody(req)) || '{}') as {
        email?: string;
        password?: string;
        name?: string;
      };
      const user = db.createUser(body.email || '', body.password || '', body.name);
      const token = signJwt({ sub: user.id, email: user.email, plan: user.plan }, JWT_SECRET);
      return sendJson(res, 201, { token, user, billingDemoMode: BILLING_DEMO_MODE });
    }

    // Auth: Login (rate-limited)
    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const rl = isRateLimited(req, 'login');
      if (rl.limited) {
        return sendJson(
          res,
          429,
          { error: `Too many login attempts. Try again in ${rl.retryAfterSec}s.` },
          { 'Retry-After': String(rl.retryAfterSec) }
        );
      }
      const body = JSON.parse((await readRawBody(req)) || '{}') as {
        email?: string;
        password?: string;
      };
      const user = db.authenticateUser(body.email || '', body.password || '');
      const token = signJwt({ sub: user.id, email: user.email, plan: user.plan }, JWT_SECRET);
      return sendJson(res, 200, { token, user, billingDemoMode: BILLING_DEMO_MODE });
    }

    // Auth: Me (refreshes subscription entitlements)
    if (pathname === '/api/auth/me' && req.method === 'GET') {
      const user = extractBearerUser(req);
      if (!user) return sendJson(res, 401, { error: 'Unauthorized or expired session' });
      const token = signJwt({ sub: user.id, email: user.email, plan: user.plan }, JWT_SECRET);
      return sendJson(res, 200, { token, user, billingDemoMode: BILLING_DEMO_MODE });
    }

    // Billing: Start Checkout (Stripe -> Lemon Squeezy -> Dev Demo Instant Upgrade)
    if (pathname === '/api/billing/checkout' && req.method === 'POST') {
      const user = extractBearerUser(req);
      if (!user) return sendJson(res, 401, { error: 'Unauthorized' });

      const body = JSON.parse((await readRawBody(req)) || '{}') as { planId?: PlanId };
      const plan = getPlanDefinition(body.planId);
      if (plan.id === 'free') {
        const updated = db.setUserSubscription({ userId: user.id, plan: 'free', status: 'active' });
        return sendJson(res, 200, { instantUpgraded: true, user: updated, message: 'Switched to Free plan' });
      }

      // 1. Real Stripe Checkout if configured
      const stripePriceId = STRIPE_PRICES[plan.id];
      if (STRIPE_SECRET_KEY && stripePriceId) {
        const session = await createStripeCheckoutSession({
          priceId: stripePriceId,
          userId: user.id,
          email: user.email,
          planId: plan.id,
        });
        return sendJson(res, 200, { checkoutUrl: session.url });
      }

      // 2. Lemon Squeezy Hosted Checkout if configured
      const lsCheckout = LEMONSQUEEZY_CHECKOUTS[plan.id];
      if (lsCheckout) {
        const checkoutUrl = `${lsCheckout}?checkout[email]=${encodeURIComponent(user.email)}&checkout[custom][user_id]=${encodeURIComponent(user.id)}&checkout[custom][plan_id]=${plan.id}`;
        return sendJson(res, 200, { checkoutUrl });
      }

      // 3. Built-in Local Demo Mode (for immediate testing before connecting Stripe/LemonSqueezy)
      if (BILLING_DEMO_MODE) {
        const updated = db.setUserSubscription({
          userId: user.id,
          plan: plan.id,
          status: 'active',
          durationDays: 30,
        });
        db.recordBillingEvent('demo_checkout', 'subscription_activated', user.id, { plan: plan.id });
        const token = signJwt({ sub: updated.id, email: updated.email, plan: updated.plan }, JWT_SECRET);
        return sendJson(res, 200, {
          instantUpgraded: true,
          user: updated,
          token,
          message: `Demo Billing Mode: Activated ${plan.name} plan for 30 days.`,
        });
      }

      return sendJson(res, 503, {
        error: 'Payment provider not configured on server. Configure Stripe, Lemon Squeezy, or redeem a license key.',
      });
    }

    // Billing: Redeem License Key
    if (pathname === '/api/billing/redeem-key' && req.method === 'POST') {
      const user = extractBearerUser(req);
      if (!user) return sendJson(res, 401, { error: 'Unauthorized' });

      const body = JSON.parse((await readRawBody(req)) || '{}') as { key?: string };
      const updated = db.redeemLicenseKey(user.id, body.key || '');
      const token = signJwt({ sub: updated.id, email: updated.email, plan: updated.plan }, JWT_SECRET);
      return sendJson(res, 200, { user: updated, token, billingDemoMode: BILLING_DEMO_MODE });
    }

    // Billing: Cancel Subscription
    if (pathname === '/api/billing/cancel' && req.method === 'POST') {
      const user = extractBearerUser(req);
      if (!user) return sendJson(res, 401, { error: 'Unauthorized' });

      const updated = db.setUserSubscription({
        userId: user.id,
        plan: 'free',
        status: 'canceled',
        currentPeriodEnd: null,
      });
      const token = signJwt({ sub: updated.id, email: updated.email, plan: updated.plan }, JWT_SECRET);
      return sendJson(res, 200, { user: updated, token, billingDemoMode: BILLING_DEMO_MODE });
    }

    // Webhook: Stripe
    if (pathname === '/api/billing/webhooks/stripe' && req.method === 'POST') {
      const rawBody = await readRawBody(req);
      if (
        STRIPE_WEBHOOK_SECRET &&
        !verifyStripeSignature(rawBody, req.headers['stripe-signature'] as string | undefined, STRIPE_WEBHOOK_SECRET)
      ) {
        return sendJson(res, 400, { error: 'Invalid Stripe webhook signature' });
      }
      const event = JSON.parse(rawBody) as {
        type: string;
        data?: { object?: Record<string, unknown> };
      };
      const obj = event.data?.object || {};
      const metadata = (obj.metadata as Record<string, string>) || {};
      const userId = metadata.user_id || (obj.client_reference_id as string | undefined);
      const planId = (metadata.plan_id as PlanId) || 'pro';

      if (event.type === 'checkout.session.completed' && userId) {
        db.setUserSubscription({
          userId,
          plan: planId,
          status: 'active',
          durationDays: 31,
          stripeCustomerId: (obj.customer as string) || null,
          stripeSubscriptionId: (obj.subscription as string) || null,
        });
        db.recordBillingEvent('stripe', event.type, userId, { planId });
      } else if (event.type === 'customer.subscription.deleted' && userId) {
        db.setUserSubscription({ userId, plan: 'free', status: 'canceled', currentPeriodEnd: null });
        db.recordBillingEvent('stripe', event.type, userId, {});
      }
      return sendJson(res, 200, { received: true });
    }

    // Webhook: Lemon Squeezy
    if (pathname === '/api/billing/webhooks/lemonsqueezy' && req.method === 'POST') {
      const rawBody = await readRawBody(req);
      if (
        LEMONSQUEEZY_WEBHOOK_SECRET &&
        !verifyLemonSqueezySignature(
          rawBody,
          req.headers['x-signature'] as string | undefined,
          LEMONSQUEEZY_WEBHOOK_SECRET
        )
      ) {
        return sendJson(res, 400, { error: 'Invalid Lemon Squeezy signature' });
      }
      const event = JSON.parse(rawBody) as {
        meta?: { event_name?: string; custom_data?: { user_id?: string; plan_id?: PlanId } };
        data?: { attributes?: { user_email?: string; renews_at?: string } };
      };
      const eventName = event.meta?.event_name || '';
      const custom = event.meta?.custom_data || {};
      const user =
        (custom.user_id ? db.getUserById(custom.user_id) : null) ||
        (event.data?.attributes?.user_email ? db.getUserByEmail(event.data.attributes.user_email) : null);

      if (user) {
        if (eventName === 'order_created' || eventName === 'subscription_created' || eventName === 'subscription_updated') {
          db.setUserSubscription({
            userId: user.id,
            plan: custom.plan_id || 'pro',
            status: 'active',
            currentPeriodEnd: event.data?.attributes?.renews_at || undefined,
            durationDays: 31,
          });
        } else if (eventName === 'subscription_cancelled' || eventName === 'subscription_expired') {
          db.setUserSubscription({ userId: user.id, plan: 'free', status: 'canceled', currentPeriodEnd: null });
        }
        db.recordBillingEvent('lemonsqueezy', eventName, user.id, custom);
      }
      return sendJson(res, 200, { received: true });
    }

    // Cloud Sync: Push Encrypted Profiles
    if (pathname === '/api/sync/push' && req.method === 'POST') {
      const user = extractBearerUser(req);
      if (!user) return sendJson(res, 401, { error: 'Unauthorized' });
      const body = JSON.parse((await readRawBody(req)) || '{}') as {
        profiles?: Array<{ profileId: string; ciphertext: string; updatedAt: string }>;
      };
      const items = Array.isArray(body.profiles) ? body.profiles : [];
      const pushed = db.upsertCloudProfiles(user.id, items);
      return sendJson(res, 200, { pushed, syncedAt: new Date().toISOString() });
    }

    // Cloud Sync: Pull Accessible Encrypted Profiles (own + shared team workspaces)
    if (pathname === '/api/sync/pull' && req.method === 'GET') {
      const user = extractBearerUser(req);
      if (!user) return sendJson(res, 401, { error: 'Unauthorized' });
      const profiles = db.listAccessibleCloudProfiles(user.id, user.email);
      return sendJson(res, 200, { profiles, syncedAt: new Date().toISOString() });
    }

    // Team Management: List / Invite / Remove
    if (pathname === '/api/team/members') {
      const user = extractBearerUser(req);
      if (!user) return sendJson(res, 401, { error: 'Unauthorized' });

      if (req.method === 'GET') {
        return sendJson(res, 200, { members: db.listTeamMembers(user.id) });
      }
      if (req.method === 'POST') {
        if (user.plan !== 'pro' && user.plan !== 'agency') {
          return sendJson(res, 403, { error: 'Team sharing requires the Pro or Agency plan.' });
        }
        const body = JSON.parse((await readRawBody(req)) || '{}') as { email?: string; role?: string };
        const member = db.addTeamMember(user.id, body.email || '', body.role || 'operator');
        return sendJson(res, 201, { member });
      }
      if (req.method === 'DELETE') {
        const id = url.searchParams.get('id') || '';
        const removed = db.removeTeamMember(user.id, id);
        return sendJson(res, 200, { removed });
      }
    }

    // Admin: Generate License Keys (for selling via Gumroad, Crypto, Telegram, etc.)
    if (pathname === '/api/admin/license-keys' && req.method === 'POST') {
      const adminHeader = req.headers['x-admin-key'];
      if (adminHeader !== ADMIN_API_KEY) {
        return sendJson(res, 403, { error: 'Invalid X-Admin-Key' });
      }
      const body = JSON.parse((await readRawBody(req)) || '{}') as {
        plan?: PlanId;
        count?: number;
        durationDays?: number;
      };
      const plan = getPlanDefinition(body.plan || 'pro').id;
      const keys = db.createLicenseKeys(plan, body.count ?? 1, body.durationDays ?? 30);
      return sendJson(res, 201, { keys });
    }

    return sendJson(res, 404, { error: `Route not found: ${pathname}` });
  } catch (err) {
    return sendJson(res, 400, { error: (err as Error).message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[GhostProfile SaaS Server] Listening on http://${HOST}:${PORT}`);
  console.log(`[GhostProfile SaaS Server] Database: ${DB_PATH}`);
  console.log(
    `[GhostProfile SaaS Server] Billing mode: ${
      BILLING_DEMO_MODE ? 'DEMO (instant upgrades + demo keys enabled)' : 'LIVE (Stripe / Lemon Squeezy)'
    }`
  );
});

process.on('SIGINT', () => {
  server.close(() => {
    db.close();
    process.exit(0);
  });
});
