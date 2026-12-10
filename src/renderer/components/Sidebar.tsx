import React from 'react';
import {
  Bot,
  Crown,
  Ghost,
  Globe,
  Layers,
  LogOut,
  Plus,
  Puzzle,
  Radio,
  Settings,
  Sparkles,
  Terminal,
} from 'lucide-react';
import type { ApiStatusInfo, AuthState, BuiltInKernelInfo, SystemTelemetry } from '@shared/types';

export type NavTab = 'profiles' | 'proxies' | 'extensions' | 'automation' | 'billing' | 'settings';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onNewProfile: () => void;
  onMassCreate: () => void;
  onLogout: () => void;
  profileCount: number;
  runningCount: number;
  proxyCount: number;
  extensionCount: number;
  apiStatus: ApiStatusInfo | null;
  kernelInfo: BuiltInKernelInfo | null;
  authState: AuthState | null;
  syncEnabled: boolean;
  telemetry: SystemTelemetry | null;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  onNewProfile,
  onMassCreate,
  onLogout,
  profileCount,
  runningCount,
  proxyCount,
  extensionCount,
  apiStatus,
  kernelInfo,
  authState,
  syncEnabled,
  telemetry,
}) => {
  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ReactNode;
    badge?: string | number;
    badgeHighlight?: boolean;
  }> = [
    {
      id: 'profiles',
      label: 'Profiles',
      icon: <Layers className="w-4 h-4" />,
      badge: profileCount,
    },
    {
      id: 'proxies',
      label: 'Proxies',
      icon: <Globe className="w-4 h-4" />,
      badge: proxyCount,
    },
    {
      id: 'extensions',
      label: 'Extensions',
      icon: <Puzzle className="w-4 h-4" />,
      badge: extensionCount,
    },
    {
      id: 'automation',
      label: 'Automation & API',
      icon: <Bot className="w-4 h-4" />,
      badge: syncEnabled ? 'SYNC' : undefined,
      badgeHighlight: syncEnabled,
    },
    {
      id: 'billing',
      label: 'Billing & Plan',
      icon: <Crown className="w-4 h-4 text-amber-400" />,
      badge: authState?.user?.plan?.toUpperCase(),
      badgeHighlight: authState?.user?.plan !== 'free',
    },
    {
      id: 'settings',
      label: 'Settings',
      icon: <Settings className="w-4 h-4" />,
    },
  ];

  return (
    <aside className="w-60 shrink-0 bg-[#0e121b] border-r border-slate-800/80 flex flex-col select-none">
      {/* Brand Header */}
      <div className="px-4 py-4 border-b border-slate-800/80 flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/20">
          <Ghost className="w-5 h-5 text-white" />
        </div>
        <div>
          <div className="text-sm font-bold tracking-tight text-white">GhostProfile</div>
          <div className="text-[11px] text-slate-400">Workspace Studio v0.1</div>
        </div>
      </div>

      {/* Primary Actions */}
      <div className="p-3 space-y-1.5">
        <button
          type="button"
          onClick={onNewProfile}
          className="w-full flex items-center justify-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold py-2.5 px-3 shadow-sm shadow-indigo-900/40 transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New Profile
        </button>
        <button
          type="button"
          onClick={onMassCreate}
          className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-indigo-500/35 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-200 text-xs font-semibold py-2 px-3 transition-colors cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
          Mass Create (100+)
        </button>
      </div>

      {/* Navigation */}
      <nav aria-label="Primary Navigation" className="flex-1 px-2.5 py-1 space-y-1">
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                isActive
                  ? 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/30'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200 border border-transparent'
              }`}
            >
              <span className="flex items-center gap-2.5">
                {item.icon}
                {item.label}
              </span>
              {item.badge !== undefined && (
                <span
                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md ${
                    item.badgeHighlight
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : isActive
                        ? 'bg-indigo-500/20 text-indigo-200'
                        : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Live Telemetry Footer */}
      <div className="p-3 border-t border-slate-800/80 space-y-2 bg-[#0b0f17]">
        <div className="flex items-center justify-between text-[11px]">
          <span className="flex items-center gap-1.5 text-slate-400">
            <Radio
              className={`w-3.5 h-3.5 ${
                runningCount > 0 ? 'text-emerald-400 animate-pulse' : 'text-slate-500'
              }`}
            />
            Active Browsers
          </span>
          <span
            className={`font-mono font-semibold ${
              runningCount > 0 ? 'text-emerald-300' : 'text-slate-500'
            }`}
          >
            {runningCount}
          </span>
        </div>

        <div className="flex items-center justify-between text-[11px]">
          <span className="flex items-center gap-1.5 text-slate-400">
            <Terminal className="w-3.5 h-3.5 text-indigo-400" />
            Local CDP API
          </span>
          <span
            className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
              apiStatus?.running
                ? 'bg-emerald-500/10 text-emerald-300'
                : 'bg-slate-800 text-slate-500'
            }`}
          >
            {apiStatus?.running ? `:${apiStatus.port}` : 'OFF'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onSelectTab('settings')}
          className="w-full flex items-center justify-between text-[11px] hover:bg-slate-800/60 rounded px-1 py-0.5 transition-colors cursor-pointer"
          title="Configure Browser Kernel in Settings"
        >
          <span className="text-slate-400">Browser Kernel</span>
          <span
            className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
              kernelInfo?.installed && kernelInfo.inUse && kernelInfo.flavor === 'fingerprint-chromium'
                ? 'bg-emerald-500/15 text-emerald-300'
                : kernelInfo?.installed && kernelInfo.inUse
                  ? 'bg-indigo-500/15 text-indigo-300'
                  : 'bg-amber-500/10 text-amber-300'
            }`}
          >
            {kernelInfo?.installed && kernelInfo.inUse
              ? kernelInfo.flavor === 'fingerprint-chromium'
                ? 'C++ Stealth'
                : 'CfT Built-in'
              : 'System'}
          </span>
        </button>

        {telemetry && (
          <div className="space-y-1 pt-1">
            <div className="flex items-center justify-between text-[10px] font-mono">
              <span className="text-slate-400">
                RAM {Math.round(telemetry.memUsedMb / 1024 * 10) / 10}/{Math.round(telemetry.memTotalMb / 1024 * 10) / 10}G
              </span>
              <span
                className={
                  telemetry.memUsedPercent >= 85
                    ? 'text-rose-400 font-semibold'
                    : telemetry.memUsedPercent >= 75
                      ? 'text-amber-300'
                      : 'text-slate-400'
                }
              >
                {telemetry.memUsedPercent}% · CPU {telemetry.cpuUsagePercent}%
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  telemetry.memUsedPercent >= 85
                    ? 'bg-rose-500'
                    : telemetry.memUsedPercent >= 75
                      ? 'bg-amber-400'
                      : 'bg-indigo-500'
                }`}
                style={{ width: `${Math.min(100, telemetry.memUsedPercent)}%` }}
              />
            </div>
          </div>
        )}

        {authState?.user && (
          <div className="pt-2 mt-1 border-t border-slate-800/80 flex items-center justify-between gap-2">
            <div className="truncate">
              <div className="text-[11px] font-medium text-slate-200 truncate">
                {authState.user.email}
              </div>
              <div className="text-[10px] text-slate-500 font-mono">
                {profileCount}/{authState.user.limits.maxProfiles} profiles · {authState.user.plan.toUpperCase()}
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              title="Sign Out"
              className="p-1.5 rounded text-slate-500 hover:bg-slate-800 hover:text-rose-300 cursor-pointer shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};
