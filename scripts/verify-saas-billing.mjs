import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 4099;
const BASE = `http://127.0.0.1:${PORT}`;
const ADMIN_KEY = 'test-admin-secret-123';
const STRIPE_WH_SECRET = 'whsec_test_stripe_secret';
const LS_WH_SECRET = 'whsec_test_ls_secret';

async function waitForServer() {
  for (let i = 0; i < 30; i++) {
    try {
      const r = await fetch(`${BASE}/health`);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('SaaS server did not start');
}

async function run() {
  const tmpDir = path.join(os.tmpdir(), `gp-saas-verify-${Date.now()}`);
  fs.mkdirSync(tmpDir, { recursive: true });

  const srv = spawn(process.execPath, [path.resolve('dist/server/index.cjs')], {
    env: {
      ...process.env,
      PORT: String(PORT),
      HOST: '127.0.0.1',
      SAAS_DB_PATH: path.join(tmpDir, 'saas.db'),
      ADMIN_API_KEY: ADMIN_KEY,
      STRIPE_WEBHOOK_SECRET: STRIPE_WH_SECRET,
      LEMONSQUEEZY_WEBHOOK_SECRET: LS_WH_SECRET,
      BILLING_DEMO_MODE: 'true',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  srv.stdout.on('data', (d) => process.stdout.write(`[Server] ${d}`));
  srv.stderr.on('data', (d) => process.stderr.write(`[Server:err] ${d}`));

  try {
    await waitForServer();

    // 1. Register new account -> Free tier
    const reg = await fetch(`${BASE}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'customer@example.com', password: 'password123', name: 'Alex' }),
    }).then((r) => r.json());

    const token = reg.token;
    const userId = reg.user.id;

    // 2. Wrong password rejected
    const badLogin = await fetch(`${BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'customer@example.com', password: 'wrongpassword' }),
    });

    // 3. Admin generates a real Pro license key
    const keyRes = await fetch(`${BASE}/api/admin/license-keys`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Key': ADMIN_KEY },
      body: JSON.stringify({ plan: 'pro', count: 1, durationDays: 30 }),
    }).then((r) => r.json());
    const generatedKey = keyRes.keys[0].key;

    // 4. Customer redeems license key -> upgrades to Pro (300 profiles, RPA enabled)
    const redeemed = await fetch(`${BASE}/api/billing/redeem-key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ key: generatedKey }),
    }).then((r) => r.json());

    // 5. Cancel -> back to Free
    const canceled = await fetch(`${BASE}/api/billing/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }).then((r) => r.json());

    // 6. Stripe Webhook HMAC verification (invalid rejected, valid upgrades to Agency)
    const stripeBody = JSON.stringify({
      type: 'checkout.session.completed',
      data: { object: { client_reference_id: userId, metadata: { user_id: userId, plan_id: 'agency' } } },
    });
    const badStripe = await fetch(`${BASE}/api/billing/webhooks/stripe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'stripe-signature': 't=123,v1=deadbeef' },
      body: stripeBody,
    });

    const ts = Math.floor(Date.now() / 1000);
    const stripeSig = crypto
      .createHmac('sha256', STRIPE_WH_SECRET)
      .update(`${ts}.${stripeBody}`)
      .digest('hex');
    const goodStripe = await fetch(`${BASE}/api/billing/webhooks/stripe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'stripe-signature': `t=${ts},v1=${stripeSig}` },
      body: stripeBody,
    });

    const afterStripe = await fetch(`${BASE}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then((r) => r.json());

    // 7. Lemon Squeezy Webhook HMAC verification -> updates to Starter
    const lsBody = JSON.stringify({
      meta: { event_name: 'subscription_created', custom_data: { user_id: userId, plan_id: 'starter' } },
      data: { attributes: { user_email: 'customer@example.com' } },
    });
    const lsSig = crypto.createHmac('sha256', LS_WH_SECRET).update(lsBody).digest('hex');
    const goodLs = await fetch(`${BASE}/api/billing/webhooks/lemonsqueezy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-signature': lsSig },
      body: lsBody,
    });

    const afterLs = await fetch(`${BASE}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then((r) => r.json());

    // 8. Demo Checkout instant upgrade to Pro
    const checkout = await fetch(`${BASE}/api/billing/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ planId: 'pro' }),
    }).then((r) => r.json());

    const checks = [
      ['New user starts on Free plan (max 5 profiles)', reg.user.plan === 'free' && reg.user.limits.maxProfiles === 5],
      ['Free user has Mass Create & RPA locked', reg.user.limits.allowMassCreate === false && reg.user.limits.allowRpaAndSync === false],
      ['Wrong password rejected (HTTP 400)', badLogin.status === 400],
      ['Admin generated valid GHOST-PRO license key', generatedKey.startsWith('GHOST-PRO-')],
      ['License key upgraded user to Pro (300 profiles + RPA)', redeemed.user.plan === 'pro' && redeemed.user.limits.maxProfiles === 300 && redeemed.user.limits.allowRpaAndSync === true],
      ['Cancel reverted user to Free', canceled.user.plan === 'free'],
      ['Invalid Stripe signature rejected (HTTP 400)', badStripe.status === 400],
      ['Valid Stripe webhook upgraded user to Agency (10,000 profiles)', goodStripe.status === 200 && afterStripe.user.plan === 'agency' && afterStripe.user.limits.maxProfiles === 10000],
      ['Valid Lemon Squeezy webhook updated user to Starter (50 profiles)', goodLs.status === 200 && afterLs.user.plan === 'starter' && afterLs.user.limits.maxProfiles === 50],
      ['Demo checkout upgraded user to Pro', checkout.instantUpgraded === true && checkout.user.plan === 'pro'],
    ];

    console.log('\n=== SAAS AUTH & BILLING VERIFICATION ===');
    let failed = 0;
    for (const [label, ok] of checks) {
      console.log(`${ok ? 'PASS' : 'FAIL'} | ${label}`);
      if (!ok) failed++;
    }
    if (failed > 0) throw new Error(`${failed} check(s) failed`);
    console.log(`\nALL ${checks.length} SAAS AUTH, SUBSCRIPTION, LICENSE & WEBHOOK CHECKS PASSED!`);
  } finally {
    srv.kill();
    await new Promise((r) => setTimeout(r, 400));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
