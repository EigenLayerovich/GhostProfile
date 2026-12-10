import React, { useState } from 'react';
import {
  Check,
  CreditCard,
  Crown,
  KeyRound,
  LogOut,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { getPlanDefinition, PLAN_LIST, type PlanId } from '@shared/plans';
import type { AuthState } from '@shared/types';

interface BillingPageProps {
  authState: AuthState;
  profileCount: number;
  runningCount: number;
  onRefresh: () => Promise<void>;
  onCheckout: (planId: PlanId) => Promise<void>;
  onRedeemKey: (key: string) => Promise<void>;
  onCancelPlan: () => Promise<void>;
  onLogout: () => Promise<void>;
}

export const BillingPage: React.FC<BillingPageProps> = ({
  authState,
  profileCount,
  runningCount,
  onRefresh,
  onCheckout,
  onRedeemKey,
  onCancelPlan,
  onLogout,
}) => {
  const [licenseKey, setLicenseKey] = useState('');
  const [busyPlan, setBusyPlan] = useState<PlanId | null>(null);
  const [redeeming, setRedeeming] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const user = authState.user;
  if (!user) return null;

  const currentPlan = getPlanDefinition(user.plan);
  const usagePct = Math.min(100, Math.round((profileCount / Math.max(1, user.limits.maxProfiles)) * 100));

  const handleUpgrade = async (planId: PlanId) => {
    setBusyPlan(planId);
    try {
      await onCheckout(planId);
    } finally {
      setBusyPlan(null);
    }
  };

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!licenseKey.trim()) return;
    setRedeeming(true);
    try {
      await onRedeemKey(licenseKey.trim());
      setLicenseKey('');
    } finally {
      setRedeeming(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="flex flex-col h-full gap-5 overflow-y-auto pr-1 pb-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-white tracking-tight">Subscription & Billing</h1>
          <p className="text-xs text-slate-400">
            Manage your GhostProfile plan, profile limits, and license keys.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={refreshing}
            onClick={handleRefresh}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#141a26] hover:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh Plan
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 px-3 py-1.5 text-xs font-medium text-rose-200 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Active Subscription Banner */}
      <section className="rounded-xl border border-indigo-500/30 bg-gradient-to-br from-[#121829] to-[#101520] p-4 grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Crown className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-bold text-white">{currentPlan.name} Plan</span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              {user.subscriptionStatus}
            </span>
          </div>
          <div className="text-xs text-slate-300">{user.email}</div>
          <div className="text-[11px] text-slate-500">
            {user.currentPeriodEnd
              ? `Active until ${new Date(user.currentPeriodEnd).toLocaleDateString()}`
              : 'Free tier — no credit card required'}
          </div>
        </div>

        <div className="space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Profile Quota</span>
            <span className="font-mono font-semibold text-slate-100">
              {profileCount} / {user.limits.maxProfiles.toLocaleString()}
            </span>
          </div>
          <progress value={usagePct} max={100} className="w-full h-2 rounded overflow-hidden" />
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Running Browsers: {runningCount} / {user.limits.maxConcurrentBrowsers}</span>
            <span>Mass Create: {user.limits.allowMassCreate ? `Up to ${user.limits.maxMassCreateBatch}` : 'Locked'}</span>
          </div>
        </div>

        <div className="flex flex-col items-end gap-2">
          {authState.billingDemoMode && (
            <span className="text-[10px] px-2 py-1 rounded bg-amber-500/15 text-amber-200 border border-amber-500/30">
              Demo Billing Mode Active (Instant Test Upgrades)
            </span>
          )}
          {user.plan !== 'free' && (
            <button
              type="button"
              onClick={onCancelPlan}
              className="text-[11px] text-slate-400 hover:text-rose-300 underline cursor-pointer"
            >
              Cancel Subscription (Revert to Free)
            </button>
          )}
        </div>
      </section>

      {/* Pricing Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {PLAN_LIST.map((plan) => {
          const isCurrent = user.plan === plan.id;
          const isBusy = busyPlan === plan.id;
          return (
            <div
              key={plan.id}
              className={`rounded-xl border p-4 flex flex-col justify-between gap-4 ${
                plan.popular
                  ? 'border-indigo-500/60 bg-indigo-950/20 shadow-lg shadow-indigo-950/30'
                  : 'border-slate-800 bg-[#101520]'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-white">{plan.name}</h2>
                  {plan.popular && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-500/25 text-indigo-200 border border-indigo-400/40">
                      <Sparkles className="w-2.5 h-2.5" /> Popular
                    </span>
                  )}
                </div>

                <div className="flex items-baseline gap-1">
                  <span className="text-2xl font-extrabold text-white">
                    ${plan.priceMonthlyUsd}
                  </span>
                  <span className="text-xs text-slate-400">/ month</span>
                </div>

                <p className="text-xs text-slate-400 leading-relaxed">{plan.tagline}</p>

                <ul className="space-y-2 pt-2 border-t border-slate-800/80 text-xs text-slate-300">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                disabled={isCurrent || Boolean(busyPlan)}
                onClick={() => handleUpgrade(plan.id)}
                className={`w-full flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  isCurrent
                    ? 'bg-slate-800 text-slate-400 cursor-default'
                    : plan.popular
                      ? 'bg-indigo-600 hover:bg-indigo-500 text-white'
                      : 'bg-slate-800 hover:bg-indigo-600 text-slate-100'
                }`}
              >
                <CreditCard className="w-3.5 h-3.5" />
                {isCurrent
                  ? 'Current Plan'
                  : isBusy
                    ? 'Processing...'
                    : plan.priceMonthlyUsd === 0
                      ? 'Switch to Free'
                      : `Upgrade to ${plan.name}`}
              </button>
            </div>
          );
        })}
      </section>

      {/* Redeem License Key */}
      <section className="rounded-xl border border-slate-800 bg-[#101520] p-4 space-y-3 text-xs">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <KeyRound className="w-4 h-4 text-indigo-400" />
          Activate a License Key
        </div>
        <p className="text-slate-400">
          Purchased a key via Crypto, Gumroad, or Reseller? Paste it below to unlock your plan immediately.
        </p>

        <form onSubmit={handleRedeem} className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={licenseKey}
            onChange={(e) => setLicenseKey(e.target.value)}
            placeholder="GHOST-PRO-XXXX-XXXX-XXXX"
            className="flex-1 min-w-[260px] rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-indigo-200 uppercase focus:outline-none focus:border-indigo-500"
          />
          <button
            type="submit"
            disabled={redeeming || !licenseKey.trim()}
            className="rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 px-4 py-2 font-semibold text-white cursor-pointer"
          >
            {redeeming ? 'Activating...' : 'Activate Key'}
          </button>
        </form>

        {authState.billingDemoMode && (
          <div className="text-[11px] text-slate-400">
            Demo keys you can try right now:{' '}
            {['GHOST-STARTER-DEMO-2026', 'GHOST-PRO-DEMO-2026', 'GHOST-AGENCY-DEMO-2026'].map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setLicenseKey(k)}
                className="mr-2 font-mono text-indigo-300 hover:text-indigo-200 underline cursor-pointer"
              >
                {k}
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
