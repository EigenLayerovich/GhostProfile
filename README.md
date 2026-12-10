# GhostProfile — Multi-Profile Workspace Browser

Isolated multi-profile Chromium workspace studio built with **Electron**, **React**, **TypeScript**, **Tailwind CSS v4**, **SQLite (`better-sqlite3`)**, and **Puppeteer Core**, plus a companion **Auth, Billing & E2E Cloud Sync Server**.

## Key Features

- **1-Click Built-in C++ Browser Kernel:** Downloads and manages `Fingerprint-Chromium` (v148.0.7778.215) with Zero-CDP native launch and Google default omnibox search.
- **Profile Isolation & Bulk Management:** Per-profile `--user-data-dir`, 1-Click Mass Create (100–1,000 profiles), Bulk Edit (groups, tags, proxy strategies, startup URLs, fingerprint regeneration), and 7-day Trash / Recycle Bin.
- **Proxy Manager & Fail-Safe Protection:** HTTP, HTTPS, and SOCKS5 support with local auth bridge, AES-256-GCM encrypted proxy passwords at rest, automatic geo/timezone matching, and **Fail-Safe Proxy Check on Launch** (blocks launch if assigned proxy is offline).
- **Cookie Tools & Cookie Robot:** JSON (Cookie-Editor / AdsPower compatible) & Netscape `cookies.txt` import/export, AES-256-GCM encrypted cookie vault in SQLite, and headless Cookie Robot warm-up with live logs.
- **Extension Manager:** Install unpacked folders, `.zip`, or `.crx` Chrome extensions once and auto-load enabled extensions into every launched profile.
- **Automation & Window Management:** 1-Click Window Tiler / Arranger, Window Synchronizer, visual RPA Script Builder & Runner, and Local CDP REST API (`http://127.0.0.1:50325`).
- **SaaS Auth, Billing, Cloud Sync & Teams:** JWT authentication, brute-force rate limiting, production fail-fast secret checks, 4 subscription tiers (`Free`, `Starter`, `Pro`, `Agency`), Stripe & Lemon Squeezy webhooks, License Keys, client-side AES-256-GCM E2E Cloud Sync, Team RBAC (`admin`, `operator`, `viewer`), and `electron-updater` auto-update support.

## Development Setup

```bash
npm install

# Run TypeScript checks & build
npm run typecheck
npm run build

# Start desktop app in dev mode
npm run dev

# Start companion Auth/Billing/Sync server (dev)
npm run server:start
```

## Build Windows Executables

```bash
npm run dist:win
```

Outputs NSIS installer (`Setup.exe`), `Portable.exe`, and unpacked app in `release/`.

## Companion Server Configuration

See [`server/README.md`](server/README.md) for environment variables (`JWT_SECRET`, `ADMIN_API_KEY`, Stripe/Lemon Squeezy keys, and `SAAS_DB_PATH`).
