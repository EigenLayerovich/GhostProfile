import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { getPlanDefinition, type PlanId } from '../src/shared/plans';
import type { AuthUserInfo } from '../src/shared/types';
import { generateLicenseKey, hashPassword, verifyPassword } from './auth-crypto';

interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  plan: PlanId;
  subscription_status: 'active' | 'trialing' | 'past_due' | 'canceled';
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  current_period_end: string | null;
  created_at: string;
  updated_at: string;
}

interface LicenseKeyRow {
  key: string;
  plan: PlanId;
  duration_days: number;
  redeemed_by: string | null;
  redeemed_at: string | null;
  created_at: string;
}

export class SaaSDatabase {
  private db: Database.Database;

  constructor(dbPath: string, seedDemoKeys = false) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.migrate();
    if (seedDemoKeys) {
      this.seedDemoLicenseKeys();
    }
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        name TEXT NOT NULL DEFAULT '',
        password_hash TEXT NOT NULL,
        plan TEXT NOT NULL DEFAULT 'free',
        subscription_status TEXT NOT NULL DEFAULT 'active',
        stripe_customer_id TEXT,
        stripe_subscription_id TEXT,
        current_period_end TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS license_keys (
        key TEXT PRIMARY KEY COLLATE NOCASE,
        plan TEXT NOT NULL,
        duration_days INTEGER NOT NULL DEFAULT 30,
        redeemed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        redeemed_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS billing_events (
        id TEXT PRIMARY KEY,
        provider TEXT NOT NULL,
        event_type TEXT NOT NULL,
        user_id TEXT,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS team_members (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        member_email TEXT NOT NULL COLLATE NOCASE,
        role TEXT NOT NULL DEFAULT 'operator',
        added_at TEXT NOT NULL,
        UNIQUE(owner_id, member_email)
      );

      CREATE TABLE IF NOT EXISTS cloud_profiles (
        profile_id TEXT NOT NULL,
        owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        ciphertext TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (owner_id, profile_id)
      );
    `);
  }

  private seedDemoLicenseKeys(): void {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(
      `INSERT OR IGNORE INTO license_keys (key, plan, duration_days, created_at) VALUES (?, ?, ?, ?)`
    );
    stmt.run('GHOST-STARTER-DEMO-2026', 'starter', 30, now);
    stmt.run('GHOST-PRO-DEMO-2026', 'pro', 30, now);
    stmt.run('GHOST-AGENCY-DEMO-2026', 'agency', 30, now);
  }

  private mapUser(row: UserRow): AuthUserInfo {
    let effectivePlan: PlanId = row.plan;
    let status = row.subscription_status;

    // Auto-downgrade expired paid subscriptions back to free
    if (effectivePlan !== 'free' && row.current_period_end) {
      if (new Date(row.current_period_end).getTime() < Date.now()) {
        effectivePlan = 'free';
        status = 'canceled';
        this.db
          .prepare(
            `UPDATE users SET plan = 'free', subscription_status = 'canceled', updated_at = ? WHERE id = ?`
          )
          .run(new Date().toISOString(), row.id);
      }
    }

    const planDef = getPlanDefinition(effectivePlan);
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      plan: planDef.id,
      subscriptionStatus: status,
      currentPeriodEnd: row.current_period_end,
      limits: { ...planDef.limits },
    };
  }

  createUser(email: string, password: string, name?: string): AuthUserInfo {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      throw new Error('Please enter a valid email address');
    }
    if (!password || password.length < 6) {
      throw new Error('Password must be at least 6 characters');
    }

    const existing = this.db
      .prepare('SELECT id FROM users WHERE email = ?')
      .get(normalizedEmail) as { id: string } | undefined;
    if (existing) {
      throw new Error('An account with this email already exists');
    }

    const id = `usr_${uuidv4().replace(/-/g, '').slice(0, 16)}`;
    const now = new Date().toISOString();
    const displayName = (name || normalizedEmail.split('@')[0]).trim();
    const pwHash = hashPassword(password);

    this.db
      .prepare(
        `INSERT INTO users (id, email, name, password_hash, plan, subscription_status, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'free', 'active', ?, ?)`
      )
      .run(id, normalizedEmail, displayName, pwHash, now, now);

    return this.getUserById(id)!;
  }

  authenticateUser(email: string, password: string): AuthUserInfo {
    const normalizedEmail = email.trim().toLowerCase();
    const row = this.db
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(normalizedEmail) as UserRow | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      throw new Error('Invalid email or password');
    }
    return this.mapUser(row);
  }

  getUserById(id: string): AuthUserInfo | null {
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
    return row ? this.mapUser(row) : null;
  }

  getUserByEmail(email: string): AuthUserInfo | null {
    const row = this.db
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(email.trim().toLowerCase()) as UserRow | undefined;
    return row ? this.mapUser(row) : null;
  }

  setUserSubscription(params: {
    userId: string;
    plan: PlanId;
    status?: 'active' | 'trialing' | 'past_due' | 'canceled';
    durationDays?: number;
    currentPeriodEnd?: string | null;
    stripeCustomerId?: string | null;
    stripeSubscriptionId?: string | null;
  }): AuthUserInfo {
    const now = new Date();
    const periodEnd =
      params.currentPeriodEnd !== undefined
        ? params.currentPeriodEnd
        : params.plan === 'free'
          ? null
          : new Date(now.getTime() + (params.durationDays ?? 30) * 86400 * 1000).toISOString();

    this.db
      .prepare(
        `UPDATE users SET
          plan = ?,
          subscription_status = ?,
          current_period_end = ?,
          stripe_customer_id = COALESCE(?, stripe_customer_id),
          stripe_subscription_id = COALESCE(?, stripe_subscription_id),
          updated_at = ?
         WHERE id = ?`
      )
      .run(
        params.plan,
        params.status ?? 'active',
        periodEnd,
        params.stripeCustomerId ?? null,
        params.stripeSubscriptionId ?? null,
        now.toISOString(),
        params.userId
      );

    const updated = this.getUserById(params.userId);
    if (!updated) throw new Error('User not found');
    return updated;
  }

  createLicenseKeys(plan: PlanId, count = 1, durationDays = 30): LicenseKeyRow[] {
    const now = new Date().toISOString();
    const safeCount = Math.min(200, Math.max(1, Math.floor(count)));
    const stmt = this.db.prepare(
      `INSERT INTO license_keys (key, plan, duration_days, created_at) VALUES (?, ?, ?, ?)`
    );
    const created: LicenseKeyRow[] = [];

    const tx = this.db.transaction(() => {
      for (let i = 0; i < safeCount; i++) {
        const key = generateLicenseKey(plan);
        stmt.run(key, plan, durationDays, now);
        created.push({
          key,
          plan,
          duration_days: durationDays,
          redeemed_by: null,
          redeemed_at: null,
          created_at: now,
        });
      }
    });
    tx();
    return created;
  }

  redeemLicenseKey(userId: string, rawKey: string): AuthUserInfo {
    const normalizedKey = rawKey.trim().toUpperCase();
    if (!normalizedKey) throw new Error('Please enter a license key');

    const row = this.db
      .prepare('SELECT * FROM license_keys WHERE key = ?')
      .get(normalizedKey) as LicenseKeyRow | undefined;

    if (!row) {
      throw new Error('Invalid license key');
    }
    if (row.redeemed_by && row.redeemed_by !== userId) {
      throw new Error('This license key has already been redeemed');
    }

    const now = new Date().toISOString();
    this.db
      .prepare('UPDATE license_keys SET redeemed_by = ?, redeemed_at = ? WHERE key = ?')
      .run(userId, now, row.key);

    this.recordBillingEvent('license_key', 'redeemed', userId, {
      key: row.key,
      plan: row.plan,
      durationDays: row.duration_days,
    });

    return this.setUserSubscription({
      userId,
      plan: row.plan,
      status: 'active',
      durationDays: row.duration_days,
    });
  }

  recordBillingEvent(
    provider: string,
    eventType: string,
    userId: string | null,
    payload: unknown
  ): void {
    this.db
      .prepare(
        `INSERT INTO billing_events (id, provider, event_type, user_id, payload_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        `evt_${uuidv4().slice(0, 12)}`,
        provider,
        eventType,
        userId,
        JSON.stringify(payload),
        new Date().toISOString()
      );
  }

  // --- Team Management ---
  listTeamMembers(ownerId: string): Array<{ id: string; email: string; role: string; addedAt: string }> {
    const rows = this.db
      .prepare('SELECT id, member_email, role, added_at FROM team_members WHERE owner_id = ? ORDER BY added_at DESC')
      .all(ownerId) as Array<{ id: string; member_email: string; role: string; added_at: string }>;
    return rows.map((r) => ({ id: r.id, email: r.member_email, role: r.role, addedAt: r.added_at }));
  }

  addTeamMember(ownerId: string, email: string, role: string): { id: string; email: string; role: string; addedAt: string } {
    const normalized = email.trim().toLowerCase();
    if (!normalized || !normalized.includes('@')) throw new Error('Enter a valid teammate email');
    const safeRole = ['admin', 'operator', 'viewer'].includes(role) ? role : 'operator';
    const id = `tm_${uuidv4().slice(0, 10)}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO team_members (id, owner_id, member_email, role, added_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(owner_id, member_email) DO UPDATE SET role = excluded.role`
      )
      .run(id, ownerId, normalized, safeRole, now);
    const row = this.db
      .prepare('SELECT id, member_email, role, added_at FROM team_members WHERE owner_id = ? AND member_email = ?')
      .get(ownerId, normalized) as { id: string; member_email: string; role: string; added_at: string };
    return { id: row.id, email: row.member_email, role: row.role, addedAt: row.added_at };
  }

  removeTeamMember(ownerId: string, memberId: string): boolean {
    const res = this.db
      .prepare('DELETE FROM team_members WHERE id = ? AND owner_id = ?')
      .run(memberId, ownerId);
    return res.changes > 0;
  }

  // --- End-to-End Encrypted Cloud Profile Sync ---
  upsertCloudProfiles(
    ownerId: string,
    items: Array<{ profileId: string; ciphertext: string; updatedAt: string }>
  ): number {
    const stmt = this.db.prepare(
      `INSERT INTO cloud_profiles (profile_id, owner_id, ciphertext, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(owner_id, profile_id) DO UPDATE SET
         ciphertext = excluded.ciphertext,
         updated_at = excluded.updated_at`
    );
    const tx = this.db.transaction(() => {
      for (const item of items) {
        if (!item.profileId || !item.ciphertext) continue;
        stmt.run(item.profileId, ownerId, item.ciphertext, item.updatedAt || new Date().toISOString());
      }
    });
    tx();
    return items.length;
  }

  listAccessibleCloudProfiles(
    userId: string,
    userEmail: string
  ): Array<{ profileId: string; ownerId: string; ciphertext: string; updatedAt: string }> {
    const teamOwners = this.db
      .prepare('SELECT owner_id FROM team_members WHERE member_email = ?')
      .all(userEmail.trim().toLowerCase()) as Array<{ owner_id: string }>;
    const ownerIds = Array.from(new Set([userId, ...teamOwners.map((t) => t.owner_id)]));
    const placeholders = ownerIds.map(() => '?').join(',');
    const rows = this.db
      .prepare(
        `SELECT profile_id, owner_id, ciphertext, updated_at
         FROM cloud_profiles WHERE owner_id IN (${placeholders})
         ORDER BY updated_at DESC`
      )
      .all(...ownerIds) as Array<{
      profile_id: string;
      owner_id: string;
      ciphertext: string;
      updated_at: string;
    }>;
    return rows.map((r) => ({
      profileId: r.profile_id,
      ownerId: r.owner_id,
      ciphertext: r.ciphertext,
      updatedAt: r.updated_at,
    }));
  }

  close(): void {
    this.db.close();
  }
}
