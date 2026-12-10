import { EventEmitter } from 'node:events';
import type { AuthState, AuthUserInfo, CheckoutSessionResult, PlanId } from '@shared/types';
import { getPlanDefinition } from '@shared/plans';

const PERSONAL_OWNER: AuthUserInfo = {
  id: 'personal-owner',
  email: 'Personal Edition (Unlocked)',
  name: 'Owner',
  plan: 'agency',
  subscriptionStatus: 'active',
  currentPeriodEnd: null,
  limits: {
    ...getPlanDefinition('agency').limits,
    maxProfiles: 100000,
    maxConcurrentBrowsers: 1000,
    maxMassCreateBatch: 1000,
  },
};

/**
 * Personal Edition AuthManager:
 * Runs 100% locally with no login, no password, no external auth server, and no plan limits.
 */
class PersonalAuthManager extends EventEmitter {
  async init(): Promise<AuthState> {
    return this.getState();
  }

  getState(): AuthState {
    return {
      authenticated: true,
      serverUrl: 'local://personal',
      user: PERSONAL_OWNER,
      billingDemoMode: false,
      lastSyncedAt: new Date().toISOString(),
    };
  }

  getToken(): string | null {
    return null;
  }

  setServerUrl(_nextUrl?: string): AuthState {
    return this.getState();
  }

  async register(_input?: unknown): Promise<AuthState> {
    return this.getState();
  }

  async login(_input?: unknown): Promise<AuthState> {
    return this.getState();
  }

  logout(): AuthState {
    return this.getState();
  }

  async refreshSubscription(): Promise<AuthState> {
    return this.getState();
  }

  async startCheckout(_planId: PlanId): Promise<CheckoutSessionResult> {
    return { instantUpgraded: true, user: PERSONAL_OWNER, message: 'Personal Edition — all features unlocked' };
  }

  async redeemLicenseKey(_key?: string): Promise<AuthState> {
    return this.getState();
  }

  async cancelSubscription(): Promise<AuthState> {
    return this.getState();
  }

  // All limits unlocked for personal use
  assertCanCreateProfiles(_addingCount: number): void {}
  assertCanMassCreate(_count: number): void {}
  assertCanLaunchBrowser(_profileId: string): void {}
  assertCanUseRpaAndSync(): void {}
  canUseLocalApi(): boolean {
    return true;
  }
}

export const authManager = new PersonalAuthManager();
