import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Cpu,
  Download,
  FolderOpen,
  Lock,
  RefreshCw,
  Save,
  Server,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  AppSettings,
  BuiltInKernelInfo,
  KernelDownloadProgress,
  TeamMemberRecord,
  TeamRole,
  UpdaterStatus,
} from '@shared/types';

interface SettingsPageProps {
  settings: AppSettings | null;
  kernelInfo: BuiltInKernelInfo | null;
  kernelProgress: KernelDownloadProgress | null;
  downloadingKernel: boolean;
  showCloudAndTeam?: boolean;
  teamMembers?: TeamMemberRecord[];
  updaterStatus?: UpdaterStatus | null;
  onSaveSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onDownloadKernel: (flavor?: 'fingerprint-chromium' | 'chrome-for-testing') => Promise<void>;
  onRemoveKernel: () => Promise<void>;
  onActivateBuiltInKernel: () => Promise<void>;
  onPushCloudSync?: () => Promise<void>;
  onPullCloudSync?: () => Promise<void>;
  onInviteTeamMember?: (email: string, role: TeamRole) => Promise<void>;
  onRemoveTeamMember?: (memberId: string) => Promise<void>;
  onCheckForUpdates?: () => Promise<void>;
  onInstallUpdate?: () => Promise<void>;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  kernelInfo,
  kernelProgress,
  downloadingKernel,
  showCloudAndTeam = false,
  teamMembers = [],
  updaterStatus = null,
  onSaveSettings,
  onDownloadKernel,
  onRemoveKernel,
  onActivateBuiltInKernel,
  onPushCloudSync,
  onPullCloudSync,
  onInviteTeamMember,
  onRemoveTeamMember,
  onCheckForUpdates,
  onInstallUpdate,
}) => {
  const [chromiumBinaryPath, setChromiumBinaryPath] = useState('');
  const [profilesDataDir, setProfilesDataDir] = useState('');
  const [localApiPort, setLocalApiPort] = useState('50325');
  const [localApiEnabled, setLocalApiEnabled] = useState(true);
  const [defaultStartupUrl, setDefaultStartupUrl] = useState('https://browserleaks.com/javascript');
  const [encryptSessionBackups, setEncryptSessionBackups] = useState(true);
  const [stealthNoCdpMode, setStealthNoCdpMode] = useState(true);
  const [verifyProxyBeforeLaunch, setVerifyProxyBeforeLaunch] = useState(true);
  const [updateFeedUrl, setUpdateFeedUrl] = useState('');
  const [batchLaunchDelayMs, setBatchLaunchDelayMs] = useState('1500');
  const [ramWarningThresholdPercent, setRamWarningThresholdPercent] = useState('85');
  const [proxyHealthCheckIntervalMin, setProxyHealthCheckIntervalMin] = useState('0');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<TeamRole>('operator');
  const [syncBusy, setSyncBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setChromiumBinaryPath(settings.chromiumBinaryPath);
    setProfilesDataDir(settings.profilesDataDir);
    setLocalApiPort(String(settings.localApiPort));
    setLocalApiEnabled(settings.localApiEnabled);
    setDefaultStartupUrl(settings.defaultStartupUrl);
    setEncryptSessionBackups(settings.encryptSessionBackups);
    setStealthNoCdpMode(settings.stealthNoCdpMode);
    setVerifyProxyBeforeLaunch(settings.verifyProxyBeforeLaunch ?? true);
    setUpdateFeedUrl(settings.updateFeedUrl ?? '');
    setBatchLaunchDelayMs(String(settings.batchLaunchDelayMs ?? 1500));
    setRamWarningThresholdPercent(String(settings.ramWarningThresholdPercent ?? 85));
    setProxyHealthCheckIntervalMin(String(settings.proxyHealthCheckIntervalMin ?? 0));
  }, [settings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings({
        chromiumBinaryPath: chromiumBinaryPath.trim(),
        profilesDataDir: profilesDataDir.trim(),
        localApiPort: Number(localApiPort) || 50325,
        localApiEnabled,
        defaultStartupUrl: defaultStartupUrl.trim(),
        encryptSessionBackups,
        stealthNoCdpMode,
        verifyProxyBeforeLaunch,
        updateFeedUrl: updateFeedUrl.trim(),
        batchLaunchDelayMs: Math.max(0, Number(batchLaunchDelayMs) || 0),
        ramWarningThresholdPercent: Math.min(98, Math.max(50, Number(ramWarningThresholdPercent) || 85)),
        proxyHealthCheckIntervalMin: Math.max(0, Number(proxyHealthCheckIntervalMin) || 0),
      });
    } finally {
      setSaving(false);
    }
  };

  const isProgressActive =
    downloadingKernel ||
    (kernelProgress &&
      ['resolving', 'downloading', 'extracting'].includes(kernelProgress.stage));

  return (
    <div className="max-w-3xl space-y-5 overflow-y-auto pr-1 pb-6">
      <div>
        <h1 className="text-lg font-bold text-white tracking-tight">Engine & Storage Settings</h1>
        <p className="text-xs text-slate-400">
          Download GhostProfile&apos;s own isolated Chromium kernel (independent of your personal Chrome), configure profile storage, and manage the Local REST API.
        </p>
      </div>

      {/* 1-Click Built-in C++ Native Browser Kernel Card */}
      <section className="rounded-xl border border-indigo-500/35 bg-gradient-to-br from-[#121829] to-[#101520] p-4 space-y-3.5 text-xs shadow-lg shadow-indigo-950/20">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-white">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Built-in C++ Stealth Browser Kernel
              {kernelInfo?.installed ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  <CheckCircle2 className="w-3 h-3" />
                  {kernelInfo.flavor === 'fingerprint-chromium' ? 'Fingerprint-Chromium C++' : 'Chrome for Testing'} · v{kernelInfo.version}
                  {kernelInfo.inUse ? ' (Active)' : ''}
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                  Not Installed (Using System Chrome + JS Overrides)
                </span>
              )}
            </div>
            <p className="text-slate-400 max-w-xl leading-relaxed">
              Downloads <strong className="text-slate-200">Fingerprint-Chromium</strong> — a C++-patched Ungoogled Chromium engine that spoofs Canvas, WebGL, Audio, Fonts, ClientRects, GPU, CPU/RAM &amp; Timezone natively inside Blink/V8 across Main Thread &amp; Web Workers, with <strong className="text-emerald-300">zero CDP connection and zero JS prototype overrides</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {kernelInfo?.installed && !kernelInfo.inUse && (
              <button
                type="button"
                disabled={Boolean(isProgressActive)}
                onClick={onActivateBuiltInKernel}
                className="rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-3 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Use Built-in Kernel
              </button>
            )}

            <button
              type="button"
              disabled={Boolean(isProgressActive)}
              onClick={() => void onDownloadKernel('fingerprint-chromium')}
              className="flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-white shadow-sm shadow-indigo-900/40 transition-colors cursor-pointer"
            >
              {isProgressActive ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              {isProgressActive
                ? 'Installing C++ Kernel...'
                : kernelInfo?.flavor === 'fingerprint-chromium'
                  ? 'Update C++ Kernel'
                  : 'Download C++ Stealth Kernel'}
            </button>

            <button
              type="button"
              disabled={Boolean(isProgressActive)}
              onClick={() => void onDownloadKernel('chrome-for-testing')}
              className="rounded-lg border border-slate-700 bg-slate-800/70 hover:bg-slate-800 disabled:opacity-50 px-2.5 py-2 text-[11px] font-medium text-slate-300 cursor-pointer"
              title="Alternative standard Chrome for Testing binary"
            >
              Chrome for Testing
            </button>

            {kernelInfo?.installed && !isProgressActive && (
              <button
                type="button"
                onClick={onRemoveKernel}
                title="Remove Built-in Kernel"
                className="p-2 rounded-lg border border-slate-700 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300 hover:border-rose-500/30 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Zero-CDP Stealth Launch Toggle */}
        <label className="flex items-start gap-2.5 rounded-lg border border-emerald-500/25 bg-emerald-950/20 px-3 py-2.5 text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={stealthNoCdpMode}
            onChange={(e) => {
              const next = e.target.checked;
              setStealthNoCdpMode(next);
              void onSaveSettings({ stealthNoCdpMode: next });
            }}
            className="mt-0.5"
          />
          <div>
            <div className="font-semibold text-emerald-200">
              Zero-CDP Native Stealth Launch (Recommended)
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              When using Fingerprint-Chromium, opens profiles with NO remote debugging port and NO attached Puppeteer/CDP session — eliminating CDP &amp; Runtime.enable detection. (Uncheck only if you want to run Window Synchronizer / RPA on manually opened profiles.)
            </div>
          </div>
        </label>

        {/* Live Download / Extraction Progress */}
        {kernelProgress && kernelProgress.stage !== 'idle' && (
          <div
            className={`rounded-lg border p-3 space-y-2 ${
              kernelProgress.stage === 'error'
                ? 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                : kernelProgress.stage === 'ready'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  : 'border-indigo-500/30 bg-[#0b0e14] text-slate-200'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-medium">
              <span>{kernelProgress.message}</span>
              {kernelProgress.stage !== 'error' && (
                <span className="font-mono text-indigo-300">{kernelProgress.percent}%</span>
              )}
            </div>
            {kernelProgress.stage !== 'error' && (
              <progress
                value={kernelProgress.percent}
                max={100}
                className="w-full h-2 rounded overflow-hidden"
              />
            )}
          </div>
        )}

        {kernelInfo?.installed && kernelInfo.executablePath && (
          <div className="rounded-lg bg-[#0b0e14] border border-slate-800 px-3 py-2 font-mono text-[11px] text-slate-300 truncate">
            <span className="text-slate-500 mr-2">Kernel Binary:</span>
            {kernelInfo.executablePath}
          </div>
        )}
      </section>

      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        {/* Custom Binary Override */}
        <section className="rounded-xl border border-slate-800 bg-[#101520] p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Cpu className="w-4 h-4 text-indigo-400" />
            Custom Browser Binary Override (Advanced)
          </div>

          <div>
            <label className="block text-slate-400 mb-1 font-medium">
              Executable Path (leave empty to auto-use Built-in Kernel or system Chrome, or point to Fingerprint-Chromium fork)
            </label>
            <input
              type="text"
              value={chromiumBinaryPath}
              onChange={(e) => setChromiumBinaryPath(e.target.value)}
              placeholder={settings?.detectedChromiumPath || 'Auto-detect Built-in Kernel or Chrome'}
              className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100 focus:outline-none focus:border-indigo-500"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Active fallback path:{' '}
              <span className="font-mono text-slate-300">
                {settings?.detectedChromiumPath || 'Not found'}
              </span>
            </p>
          </div>

          <div>
            <label className="block text-slate-400 mb-1 font-medium">Default Startup URL</label>
            <input
              type="url"
              value={defaultStartupUrl}
              onChange={(e) => setDefaultStartupUrl(e.target.value)}
              className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100"
            />
          </div>
        </section>

        {/* Storage & Encryption */}
        <section className="rounded-xl border border-slate-800 bg-[#101520] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Lock className="w-4 h-4 text-emerald-400" />
              Profile Isolation & Encrypted Sessions
            </div>
            <button
              type="button"
              onClick={() => void window.ghostApi.openDataFolder()}
              className="flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" /> Open Profiles Folder
            </button>
          </div>

          <div>
            <label className="block text-slate-400 mb-1 font-medium">
              Isolated `--user-data-dir` Root Directory
            </label>
            <input
              type="text"
              value={profilesDataDir}
              onChange={(e) => setProfilesDataDir(e.target.value)}
              className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100"
            />
          </div>

          <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={encryptSessionBackups}
              onChange={(e) => setEncryptSessionBackups(e.target.checked)}
            />
            <span>
              Encrypt cookie &amp; session snapshots with AES-256-GCM in SQLite on profile close (proxy passwords are always AES-256-GCM encrypted at rest)
            </span>
          </label>

          <label className="flex items-start gap-2.5 rounded-lg border border-amber-500/25 bg-amber-950/15 px-3 py-2.5 text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={verifyProxyBeforeLaunch}
              onChange={(e) => setVerifyProxyBeforeLaunch(e.target.checked)}
              className="mt-0.5"
            />
            <div>
              <div className="flex items-center gap-1.5 font-semibold text-amber-200">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                Fail-Safe Proxy Check Before Launch (Recommended)
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Tests assigned proxy connectivity and auto-refreshes exit IP/Timezone before opening Chromium. Blocks launch if the proxy is dead so your real IP can never leak.
              </div>
            </div>
          </label>
        </section>

        {/* Local REST API */}
        <section className="rounded-xl border border-slate-800 bg-[#101520] p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Server className="w-4 h-4 text-indigo-400" />
            Local CDP Automation REST API
          </div>

          <div className="grid grid-cols-2 gap-3 items-center">
            <div>
              <label className="block text-slate-400 mb-1 font-medium">API Port (127.0.0.1)</label>
              <input
                type="number"
                min={1024}
                max={65535}
                value={localApiPort}
                onChange={(e) => setLocalApiPort(e.target.value)}
                className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100"
              />
            </div>
            <label className="flex items-center gap-2 text-slate-300 mt-5 cursor-pointer">
              <input
                type="checkbox"
                checked={localApiEnabled}
                onChange={(e) => setLocalApiEnabled(e.target.checked)}
              />
              <span>Enable Local REST API Server</span>
            </label>
          </div>
        </section>

        {/* Batch Launch Guardrails & Background Proxy Monitor */}
        <section className="rounded-xl border border-slate-800 bg-[#101520] p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            Batch Launch Guardrails &amp; Proxy Health Monitor
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-slate-400 mb-1 font-medium">
                Batch Launch Delay (ms)
              </label>
              <input
                type="number"
                min={0}
                max={15000}
                step={250}
                value={batchLaunchDelayMs}
                onChange={(e) => setBatchLaunchDelayMs(e.target.value)}
                className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                Stagger delay between profiles when launching multiple windows.
              </p>
            </div>
            <div>
              <label className="block text-slate-400 mb-1 font-medium">
                RAM Guardrail Threshold (%)
              </label>
              <input
                type="number"
                min={50}
                max={98}
                value={ramWarningThresholdPercent}
                onChange={(e) => setRamWarningThresholdPercent(e.target.value)}
                className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                Pauses batch launches &amp; warns when host memory exceeds limit.
              </p>
            </div>
            <div>
              <label className="block text-slate-400 mb-1 font-medium">
                Auto Proxy Check (min)
              </label>
              <input
                type="number"
                min={0}
                max={1440}
                value={proxyHealthCheckIntervalMin}
                onChange={(e) => setProxyHealthCheckIntervalMin(e.target.value)}
                className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                0 = manual only; e.g. 30 alerts you if rented proxies expire/drop.
              </p>
            </div>
          </div>
        </section>

        {/* Auto-Updater */}
        <section className="rounded-xl border border-slate-800 bg-[#101520] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Download className="w-4 h-4 text-indigo-400" />
              Application Auto-Updater
              {updaterStatus && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                  v{updaterStatus.currentVersion} · {updaterStatus.state}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {updaterStatus?.state === 'downloaded' && onInstallUpdate && (
                <button
                  type="button"
                  onClick={() => void onInstallUpdate()}
                  className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                >
                  Restart to Install
                </button>
              )}
              {onCheckForUpdates && (
                <button
                  type="button"
                  onClick={() => void onCheckForUpdates()}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/70 hover:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Check for Updates
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="block text-slate-400 mb-1 font-medium">
              Release Feed URL (optional — GitHub Releases or generic update server URL)
            </label>
            <input
              type="url"
              value={updateFeedUrl}
              onChange={(e) => setUpdateFeedUrl(e.target.value)}
              placeholder="https://releases.yourdomain.com/ghostprofile"
              className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100"
            />
          </div>

          {updaterStatus && (
            <div className="text-[11px] text-slate-400">
              {updaterStatus.message}
              {updaterStatus.percent !== undefined && updaterStatus.state === 'downloading'
                ? ` (${updaterStatus.percent}%)`
                : ''}
            </div>
          )}
        </section>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>

      {/* E2E Encrypted Cloud Sync & Team Sharing (SaaS Edition) */}
      {showCloudAndTeam && (
        <section className="rounded-xl border border-indigo-500/30 bg-[#101520] p-4 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Users className="w-4 h-4 text-indigo-400" />
                Encrypted Cloud Sync &amp; Team Sharing
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Profiles and session cookies are encrypted client-side with AES-256-GCM before upload so your server only stores opaque ciphertext.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {onPushCloudSync && (
                <button
                  type="button"
                  disabled={syncBusy}
                  onClick={async () => {
                    setSyncBusy(true);
                    try {
                      await onPushCloudSync();
                    } finally {
                      setSyncBusy(false);
                    }
                  }}
                  className="flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-3 py-1.5 font-semibold text-white cursor-pointer"
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  Push to Cloud
                </button>
              )}
              {onPullCloudSync && (
                <button
                  type="button"
                  disabled={syncBusy}
                  onClick={async () => {
                    setSyncBusy(true);
                    try {
                      await onPullCloudSync();
                    } finally {
                      setSyncBusy(false);
                    }
                  }}
                  className="flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/15 hover:bg-indigo-500/25 disabled:opacity-50 px-3 py-1.5 font-semibold text-indigo-200 cursor-pointer"
                >
                  <CloudDownload className="w-3.5 h-3.5" />
                  Pull from Cloud
                </button>
              )}
            </div>
          </div>

          {/* Team Members */}
          <div className="pt-3 border-t border-slate-800 space-y-2.5">
            <div className="font-semibold text-slate-200">Team Members (RBAC)</div>
            {onInviteTeamMember && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="teammate@agency.com"
                  className="flex-1 min-w-[200px] rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-1.5 text-slate-100"
                />
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as TeamRole)}
                  className="rounded-lg bg-[#0b0e14] border border-slate-700/80 px-2.5 py-1.5 text-slate-200"
                >
                  <option value="admin">Admin</option>
                  <option value="operator">Operator</option>
                  <option value="viewer">Viewer</option>
                </select>
                <button
                  type="button"
                  disabled={!inviteEmail.trim()}
                  onClick={async () => {
                    if (!inviteEmail.trim()) return;
                    await onInviteTeamMember(inviteEmail.trim(), inviteRole);
                    setInviteEmail('');
                  }}
                  className="flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 px-3 py-1.5 font-semibold text-white cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" /> Invite
                </button>
              </div>
            )}

            {teamMembers.length === 0 ? (
              <div className="text-[11px] text-slate-500">No team members invited yet.</div>
            ) : (
              <div className="space-y-1.5">
                {teamMembers.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between rounded-lg bg-[#0b0e14] border border-slate-800 px-3 py-2"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-slate-200">{m.email}</span>
                      <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 font-mono text-[10px] uppercase">
                        {m.role}
                      </span>
                    </div>
                    {onRemoveTeamMember && (
                      <button
                        type="button"
                        onClick={() => void onRemoveTeamMember(m.id)}
                        className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                        title="Remove team member"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
