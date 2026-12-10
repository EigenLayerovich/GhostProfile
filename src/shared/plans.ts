export type PlanId = 'free' | 'starter' | 'pro' | 'agency';

export interface PlanLimits {
  maxProfiles: number;
  maxConcurrentBrowsers: number;
  allowMassCreate: boolean;
  maxMassCreateBatch: number;
  allowRpaAndSync: boolean;
  allowLocalApi: boolean;
}

export interface PlanDefinition {
  id: PlanId;
  name: string;
  priceMonthlyUsd: number;
  tagline: string;
  popular?: boolean;
  limits: PlanLimits;
  features: string[];
}

export const PLAN_CATALOG: Record<PlanId, PlanDefinition> = {
  free: {
    id: 'free',
    name: 'Free',
    priceMonthlyUsd: 0,
    tagline: 'Try GhostProfile with isolated profiles on one machine.',
    limits: {
      maxProfiles: 5,
      maxConcurrentBrowsers: 2,
      allowMassCreate: false,
      maxMassCreateBatch: 0,
      allowRpaAndSync: false,
      allowLocalApi: false,
    },
    features: [
      'Up to 5 browser profiles',
      '2 simultaneous running browsers',
      'Built-in isolated Chromium kernel',
      'Deterministic Canvas, WebGL & WebRTC protection',
      'HTTP / HTTPS / SOCKS5 proxy manager',
    ],
  },
  starter: {
    id: 'starter',
    name: 'Starter',
    priceMonthlyUsd: 9,
    tagline: 'For solo marketers, QA engineers & e-commerce operators managing dozens of workspaces.',
    limits: {
      maxProfiles: 50,
      maxConcurrentBrowsers: 15,
      allowMassCreate: true,
      maxMassCreateBatch: 50,
      allowRpaAndSync: false,
      allowLocalApi: true,
    },
    features: [
      'Up to 50 isolated browser workspaces',
      '15 simultaneous running browsers',
      '1-click Mass Create (up to 50/batch)',
      'Local CDP REST API for Puppeteer / Playwright',
      'AES-256-GCM encrypted cookie & proxy vault',
    ],
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    priceMonthlyUsd: 29,
    tagline: 'Full workflow automation, Cookie Robot & high-scale workspace management.',
    popular: true,
    limits: {
      maxProfiles: 300,
      maxConcurrentBrowsers: 50,
      allowMassCreate: true,
      maxMassCreateBatch: 300,
      allowRpaAndSync: true,
      allowLocalApi: true,
    },
    features: [
      'Up to 300 isolated browser workspaces',
      '50 simultaneous running browsers',
      '1-click Mass Create (up to 300/batch)',
      'Window Synchronizer, Cookie Robot & RPA Runner',
      'E2E Encrypted Cloud Sync + Proxy Fail-Safe',
    ],
  },
  agency: {
    id: 'agency',
    name: 'Agency',
    priceMonthlyUsd: 69,
    tagline: 'Enterprise scale for agencies, QA teams & multi-region client operations.',
    limits: {
      maxProfiles: 10000,
      maxConcurrentBrowsers: 500,
      allowMassCreate: true,
      maxMassCreateBatch: 1000,
      allowRpaAndSync: true,
      allowLocalApi: true,
    },
    features: [
      'Up to 10,000 isolated browser workspaces',
      'Unlimited simultaneous browsers (hardware-bound)',
      '1-click Mass Create (up to 1,000/batch)',
      'Team RBAC Sharing, Cloud Sync & Full REST API',
      'Isolated C++ Chromium kernel & custom extensions',
    ],
  },
};

export const PLAN_LIST: PlanDefinition[] = [
  PLAN_CATALOG.free,
  PLAN_CATALOG.starter,
  PLAN_CATALOG.pro,
  PLAN_CATALOG.agency,
];

export function getPlanDefinition(planId: string | undefined | null): PlanDefinition {
  if (planId && planId in PLAN_CATALOG) {
    return PLAN_CATALOG[planId as PlanId];
  }
  return PLAN_CATALOG.free;
}
