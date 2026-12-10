# GhostProfile SaaS Auth, Subscription & License Server

This standalone Node.js backend powers user accounts, JWT authentication, subscription plans (`Free`, `Starter $9/mo`, `Pro $29/mo`, `Agency $69/mo`), Stripe/Lemon Squeezy billing webhooks, and redeemable license keys (`GHOST-PRO-...`).

## Run Locally (Development / Testing)

```powershell
npm run server:start
```

Starts on `http://127.0.0.1:4000` in **Demo Billing Mode** (instant test upgrades + pre-seeded demo keys):
- `GHOST-STARTER-DEMO-2026` (Starter, 30 days)
- `GHOST-PRO-DEMO-2026` (Pro, 30 days)
- `GHOST-AGENCY-DEMO-2026` (Agency, 30 days)

## Production Environment Variables

Deploy this server to Railway, Render, Fly.io, or any VPS with:

```env
PORT=4000
HOST=0.0.0.0
JWT_SECRET=<generate-64-char-random-secret>
ADMIN_API_KEY=<generate-strong-admin-secret>
BILLING_DEMO_MODE=false
APP_PUBLIC_URL=https://api.yourdomain.com

# Option A: Stripe Subscriptions
STRIPE_SECRET_KEY=sk_live_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_PRICE_STARTER=price_...
STRIPE_PRICE_PRO=price_...
STRIPE_PRICE_AGENCY=price_...

# Option B: Lemon Squeezy (handles global VAT/taxes as Merchant of Record)
LEMONSQUEEZY_WEBHOOK_SECRET=...
LEMONSQUEEZY_CHECKOUT_STARTER=https://yourstore.lemonsqueezy.com/buy/...
LEMONSQUEEZY_CHECKOUT_PRO=https://yourstore.lemonsqueezy.com/buy/...
LEMONSQUEEZY_CHECKOUT_AGENCY=https://yourstore.lemonsqueezy.com/buy/...
```

## Generate License Keys (Sell via Crypto / Gumroad / Telegram)

```bash
curl -X POST https://api.yourdomain.com/api/admin/license-keys \
  -H "Content-Type: application/json" \
  -H "X-Admin-Key: YOUR_ADMIN_API_KEY" \
  -d '{"plan":"pro","count":10,"durationDays":30}'
```

Customers paste any generated `GHOST-PRO-XXXX-XXXX-XXXX` key inside **GhostProfile → Billing & Plan → Activate License Key**.
