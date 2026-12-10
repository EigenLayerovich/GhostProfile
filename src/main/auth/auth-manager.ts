import { EventEmitter } from 'node:events';
import { shell } from 'electron';
import type { AuthState, AuthUserInfo, CheckoutSessionResult, PlanId } from '@shared/types';
import { getPlanDefinition } from '@shared/plans';
import { decryptPayload, encryptPayload, getDb } from '../db/database';
import { listProfiles } from '../db/profiles-repo';
import { browserManager } from '../browser/browser-launcher';

const SETTING_AUTH_SERVER = 'saas_server_url';
const SETTING_AUTH_SESSION = 'saas_encrypted_session';

interface StoredSession {
  token: string;
  user: AuthUserInfo;
  billingDemoMode: boolean;
  lastSyncedAt: string;
}

class AuthManager extends EventEmitter {
  private serverUrl = process.env.GHOSTPROFILE_AUTH_URL || 'http://127.0.0.1:4000';
  private token: string | null = null;
  private user: AuthUserInfo | null = null;
  private billingDemoMode = false;
  private lastSyncedAt: string | null = null;

  private getSetting(key: string): string | null {
    const db = getDb();
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as
      | { value: string }
      | undefined;
    return row ? row.value : null;
  }

  private setSetting(key: string, value: string): void {
    const db = getDb();
    db.prepare(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    ).run(key, value);
  }

  private deleteSetting(key: string): void {
    const db = getDb();
    db.prepare('DELETE FROM settings WHERE key = ?').run(key);
  }

  private persistSession(): void {
    if (!this.token || !this.user) {
      this.deleteSetting(SETTING_AUTH_SESSION);
      return;
    }
    const payload: StoredSession = {
      token: this.token,
      user: this.user,
      billingDemoMode: this.billingDemoMode,
      lastSyncedAt: this.lastSyncedAt || new Date().toISOString(),
    };
    this.setSetting(SETTING_AUTH_SESSION, encryptPayload(JSON.stringify(payload)));
  }

  private emitChanged(): void {
    this.emit('auth-changed', this.getState());
  }

  async init(): Promise<AuthState> {
    const savedUrl = this.getSetting(SETTING_AUTH_SERVER);
    if (savedUrl && !process.env.GHOSTPROFILE_AUTH_URL) {
      this.serverUrl = savedUrl;
    }

    const rawSession = this.getSetting(SETTING_AUTH_SESSION);
    if (rawSession) {
      try {
        const parsed = JSON.parse(decryptPayload(rawSession)) as StoredSession;
        this.token = parsed.token;
        this.user = parsed.user;
        this.billingDemoMode = Boolean(parsed.billingDemoMode);
        this.lastSyncedAt = parsed.lastSyncedAt;
      } catch {
        this.deleteSetting(SETTING_AUTH_SESSION);
      }
    }

    if (this.token) {
      await this.refreshSubscription().catch(() => {
        // Keep cached session if SaaS server is temporarily offline
      });
    }

    return this.getState();
  }

  getToken(): string | null {
    return this.token;
  }

  getState(): AuthState {
    return {
      authenticated: Boolean(this.token && this.user),
      serverUrl: this.serverUrl,
      user: this.user ? { ...this.user, limits: { ...this.user.limits } } : null,
      billingDemoMode: this.billingDemoMode,
      lastSyncedAt: this.lastSyncedAt,
    };
  }

  setServerUrl(nextUrl: string): AuthState {
    const cleaned = nextUrl.trim().replace(/\/+$/, '');
    if (!cleaned || !/^https?:\/\//i.test(cleaned)) {
      throw new Error('Server URL must start with http:// or https://');
    }
    this.serverUrl = cleaned;
    this.setSetting(SETTING_AUTH_SERVER, cleaned);
    this.emitChanged();
    return this.getState();
  }

  private async apiRequest<T>(
    endpoint: string,
    options: { method?: 'GET' | 'POST'; body?: unknown; auth?: boolean } = {}
  ): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (options.auth && this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    let res: Response;
    try {
      res = await fetch(`${this.serverUrl}${endpoint}`, {
        method: options.method || 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
    } catch {
      throw new Error(
        `Cannot connect to GhostProfile Auth Server (${this.serverUrl}). Make sure the SaaS server is running.`
      );
    }

    const json = (await res.json().catch(() => ({}))) as { error?: string } & T;
    if (!res.ok) {
      if (res.status === 401 && options.auth) {
        this.token = null;
        this.user = null;
        this.persistSession();
        this.emitChanged();
      }
      throw new Error(json.error || `Server error (HTTP ${res.status})`);
    }
    return json;
  }

  async register(input: { email: string; password: string; name?: string }): Promise<AuthState> {
    const data = await this.apiRequest<{
      token: string;
      user: AuthUserInfo;
      billingDemoMode?: boolean;
    }>('/api/auth/register', { method: 'POST', body: input });

    this.token = data.token;
    this.user = data.user;
    this.billingDemoMode = Boolean(data.billingDemoMode);
    this.lastSyncedAt = new Date().toISOString();
    this.persistSession();
    this.emitChanged();
    return this.getState();
  }

  async login(input: { email: string; password: string }): Promise<AuthState> {
    const data = await this.apiRequest<{
      token: string;
      user: AuthUserInfo;
      billingDemoMode?: boolean;
    }>('/api/auth/login', { method: 'POST', body: input });

    this.token = data.token;
    this.user = data.user;
    this.billingDemoMode = Boolean(data.billingDemoMode);
    this.lastSyncedAt = new Date().toISOString();
    this.persistSession();
    this.emitChanged();
    return this.getState();
  }

  logout(): AuthState {
    this.token = null;
    this.user = null;
    this.lastSyncedAt = null;
    this.persistSession();
    this.emitChanged();
    return this.getState();
  }

  async refreshSubscription(): Promise<AuthState> {
    if (!this.token) return this.getState();
    const data = await this.apiRequest<{
      token: string;
      user: AuthUserInfo;
      billingDemoMode?: boolean;
    }>('/api/auth/me', { method: 'GET', auth: true });

    this.token = data.token;
    this.user = data.user;
    this.billingDemoMode = Boolean(data.billingDemoMode);
    this.lastSyncedAt = new Date().toISOString();
    this.persistSession();
    this.emitChanged();
    return this.getState();
  }

  async startCheckout(planId: PlanId): Promise<CheckoutSessionResult> {
    if (!this.token) throw new Error('Please sign in first');

    const data = await this.apiRequest<
      CheckoutSessionResult & { token?: string; user?: AuthUserInfo }
    >('/api/billing/checkout', {
      method: 'POST',
      auth: true,
      body: { planId },
    });

    if (data.checkoutUrl) {
      await shell.openExternal(data.checkoutUrl);
    }

    if (data.instantUpgraded && data.user) {
      if (data.token) this.token = data.token;
      this.user = data.user;
      this.lastSyncedAt = new Date().toISOString();
      this.persistSession();
      this.emitChanged();
    }

    return data;
  }

  async redeemLicenseKey(key: string): Promise<AuthState> {
    if (!this.token) throw new Error('Please sign in first');

    const data = await this.apiRequest<{
      token: string;
      user: AuthUserInfo;
      billingDemoMode?: boolean;
    }>('/api/billing/redeem-key', {
      method: 'POST',
      auth: true,
      body: { key },
    });

    this.token = data.token;
    this.user = data.user;
    this.billingDemoMode = Boolean(data.billingDemoMode);
    this.lastSyncedAt = new Date().toISOString();
    this.persistSession();
    this.emitChanged();
    return this.getState();
  }

  async cancelSubscription(): Promise<AuthState> {
    if (!this.token) throw new Error('Please sign in first');

    const data = await this.apiRequest<{
      token: string;
      user: AuthUserInfo;
      billingDemoMode?: boolean;
    }>('/api/billing/cancel', {
      method: 'POST',
      auth: true,
    });

    this.token = data.token;
    this.user = data.user;
    this.lastSyncedAt = new Date().toISOString();
    this.persistSession();
    this.emitChanged();
    return this.getState();
  }

  // =========================================================================
  // SERVER-VERIFIED ENTITLEMENT & QUOTA GUARDS
  // =========================================================================
  private getEffectiveUser(): AuthUserInfo {
    if (process.env.GHOSTPROFILE_BYPASS_AUTH === '1') {
      const agency = getPlanDefinition('agency');
      return {
        id: 'dev-bypass',
        email: 'dev@local',
        name: 'Developer',
        plan: 'agency',
        subscriptionStatus: 'active',
        currentPeriodEnd: null,
        limits: agency.limits,
      };
    }
    if (!this.user) {
      throw new Error('AUTH_REQUIRED: Please sign in to your GhostProfile account.');
    }
    return this.user;
  }

  assertCanCreateProfiles(addingCount: number): void {
    const user = this.getEffectiveUser();
    const existing = listProfiles().length;
    if (existing + addingCount > user.limits.maxProfiles) {
      throw new Error(
        `PLAN_LIMIT: Your ${getPlanDefinition(user.plan).name} plan allows up to ${user.limits.maxProfiles} profiles (you have ${existing}). Upgrade in Billing & Plan to create more.`
      );
    }
  }

  assertCanMassCreate(count: number): void {
    const user = this.getEffectiveUser();
    if (!user.limits.allowMassCreate) {
      throw new Error(
        `PLAN_LIMIT: Mass Create is available on Starter ($9/mo), Pro, and Agency plans. Upgrade in Billing & Plan to unlock 1-click Mass Create.`
      );
    }
    if (count > user.limits.maxMassCreateBatch) {
      throw new Error(
        `PLAN_LIMIT: Your ${getPlanDefinition(user.plan).name} plan supports up to ${user.limits.maxMassCreateBatch} profiles per Mass Create batch.`
      );
    }
    this.assertCanCreateProfiles(count);
  }

  assertCanLaunchBrowser(profileId: string): void {
    const user = this.getEffectiveUser();
    if (browserManager.isRunning(profileId)) return;
    const runningCount = browserManager.listRunning().length;
    if (runningCount >= user.limits.maxConcurrentBrowsers) {
      throw new Error(
        `PLAN_LIMIT: Your ${getPlanDefinition(user.plan).name} plan allows up to ${user.limits.maxConcurrentBrowsers} simultaneous running browser(s). Stop an active profile or upgrade in Billing & Plan.`
      );
    }
  }

  assertCanUseRpaAndSync(): void {
    const user = this.getEffectiveUser();
    if (!user.limits.allowRpaAndSync) {
      throw new Error(
        `PLAN_LIMIT: Window Synchronizer & RPA Runner require the Pro ($29/mo) or Agency plan. Upgrade in Billing & Plan to unlock.`
      );
    }
  }

  canUseLocalApi(): boolean {
    if (process.env.GHOSTPROFILE_BYPASS_AUTH === '1') return true;
    return Boolean(this.user?.limits.allowLocalApi);
  }
}

export const authManager = new AuthManager();
