import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AccountVault,
  ApiStatusInfo,
  AppSettings,
  AuthState,
  BuiltInKernelInfo,
  BulkEditInput,
  CookieRobotInput,
  CookieRobotLog,
  ExtensionRecord,
  ExtensionScope,
  GroupRecord,
  KernelDownloadProgress,
  MassCreateInput,
  PlanId,
  ProfileInput,
  ProfileRecord,
  ProxyInput,
  ProxyProtocol,
  ProxyRecord,
  RpaRunLog,
  RpaScriptRecord,
  RunningProfileInfo,
  SyncState,
  SystemTelemetry,
  TeamMemberRecord,
  TeamRole,
  UpdaterStatus,
} from '@shared/types';
import { AuthScreen } from './components/AuthScreen';
import { Sidebar, type NavTab } from './components/Sidebar';
import { ProfileModal } from './components/ProfileModal';
import { MassCreateModal } from './components/MassCreateModal';
import { BulkImportModal } from './components/BulkImportModal';
import { BulkEditModal } from './components/BulkEditModal';
import { CookieModal } from './components/CookieModal';
import { VaultModal } from './components/VaultModal';
import { ProxyModal } from './components/ProxyModal';
import { ProfilesPage } from './pages/ProfilesPage';
import { ProxiesPage } from './pages/ProxiesPage';
import { ExtensionsPage } from './pages/ExtensionsPage';
import { AutomationPage } from './pages/AutomationPage';
import { BillingPage } from './pages/BillingPage';
import { SettingsPage } from './pages/SettingsPage';

interface ToastItem {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'error';
}

export const App: React.FC = () => {
  const [authState, setAuthState] = useState<AuthState | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('profiles');
  const [profiles, setProfiles] = useState<ProfileRecord[]>([]);
  const [trashedProfiles, setTrashedProfiles] = useState<ProfileRecord[]>([]);
  const [groups, setGroups] = useState<GroupRecord[]>([]);
  const [proxies, setProxies] = useState<ProxyRecord[]>([]);
  const [extensions, setExtensions] = useState<ExtensionRecord[]>([]);
  const [runningProfiles, setRunningProfiles] = useState<RunningProfileInfo[]>([]);
  const [rpaScripts, setRpaScripts] = useState<RpaScriptRecord[]>([]);
  const [rpaLogs, setRpaLogs] = useState<RpaRunLog[]>([]);
  const [cookieRobotLogs, setCookieRobotLogs] = useState<CookieRobotLog[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMemberRecord[]>([]);
  const [updaterStatus, setUpdaterStatus] = useState<UpdaterStatus | null>(null);
  const [syncState, setSyncState] = useState<SyncState>({
    enabled: false,
    masterProfileId: null,
    followerProfileIds: [],
  });
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [kernelInfo, setKernelInfo] = useState<BuiltInKernelInfo | null>(null);
  const [kernelProgress, setKernelProgress] = useState<KernelDownloadProgress | null>(null);
  const [downloadingKernel, setDownloadingKernel] = useState(false);
  const [apiStatus, setApiStatus] = useState<ApiStatusInfo | null>(null);

  const [launchingIds, setLaunchingIds] = useState<Set<string>>(new Set());
  const [checkingProxyIds, setCheckingProxyIds] = useState<Set<string>>(new Set());
  const [rotatingProxyIds, setRotatingProxyIds] = useState<Set<string>>(new Set());
  const [telemetry, setTelemetry] = useState<SystemTelemetry | null>(null);

  // Modals
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<ProfileRecord | null>(null);
  const [massCreateOpen, setMassCreateOpen] = useState(false);
  const [bulkImportOpen, setBulkImportOpen] = useState(false);
  const [bulkEditIds, setBulkEditIds] = useState<string[] | null>(null);
  const [cookieProfile, setCookieProfile] = useState<ProfileRecord | null>(null);
  const [vaultProfile, setVaultProfile] = useState<ProfileRecord | null>(null);
  const [proxyModalOpen, setProxyModalOpen] = useState(false);
  const [editingProxy, setEditingProxy] = useState<ProxyRecord | null>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const toast = useCallback((message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const handleActionError = useCallback(
    (err: unknown) => {
      const raw = (err as Error)?.message || String(err);
      const cleaned = raw.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, '');
      if (cleaned.includes('PLAN_LIMIT:')) {
        toast(cleaned.replace('PLAN_LIMIT:', '').trim(), 'error');
        setActiveTab('billing');
      } else if (cleaned.includes('PROXY_OFFLINE:')) {
        toast(cleaned.replace('PROXY_OFFLINE:', '').trim(), 'error');
      } else {
        toast(cleaned, 'error');
      }
    },
    [toast]
  );

  const loadAll = useCallback(async () => {
    const [auth, p, trashed, g, prx, exts, run, scripts, sync, st, kern, api, upd] =
      await Promise.all([
        window.ghostApi.getAuthState(),
        window.ghostApi.listProfiles(),
        window.ghostApi.listTrashedProfiles(),
        window.ghostApi.listGroups(),
        window.ghostApi.listProxies(),
        window.ghostApi.listExtensions(),
        window.ghostApi.listRunningProfiles(),
        window.ghostApi.listRpaScripts(),
        window.ghostApi.getSyncState(),
        window.ghostApi.getSettings(),
        window.ghostApi.getKernelInfo(),
        window.ghostApi.getApiStatus(),
        window.ghostApi.getUpdaterStatus(),
      ]);
    setAuthState(auth);
    setProfiles(p);
    setTrashedProfiles(trashed);
    setGroups(g);
    setProxies(prx);
    setExtensions(exts);
    setRunningProfiles(run);
    setRpaScripts(scripts);
    setSyncState(sync);
    setSettings(st);
    setKernelInfo(kern);
    setApiStatus(api);
    setUpdaterStatus(upd);
    if (auth.authenticated) {
      window.ghostApi
        .listTeamMembers()
        .then(setTeamMembers)
        .catch(() => setTeamMembers([]));
    }
  }, []);

  useEffect(() => {
    void loadAll();
    const unsubRun = window.ghostApi.onRunningProfilesChanged((list) => {
      setRunningProfiles(list);
      void window.ghostApi.listProfiles().then(setProfiles);
    });
    const unsubLog = window.ghostApi.onRpaLog((entry) => {
      setRpaLogs((prev) => [...prev.slice(-200), entry]);
    });
    const unsubRobot = window.ghostApi.onCookieRobotLog((entry) => {
      setCookieRobotLogs((prev) => [...prev.slice(-200), entry]);
    });
    const unsubSync = window.ghostApi.onSyncStateChanged((next) => {
      setSyncState(next);
    });
    const unsubKernel = window.ghostApi.onKernelProgress((progress) => {
      setKernelProgress(progress);
    });
    const unsubAuth = window.ghostApi.onAuthStateChanged((nextAuth) => {
      setAuthState(nextAuth);
    });
    const unsubUpdater = window.ghostApi.onUpdaterStatus((status) => {
      setUpdaterStatus(status);
    });
    const unsubProxyAlert = window.ghostApi.onProxyHealthAlert((alert) => {
      toast(`Proxy Alert (${alert.proxyName}): ${alert.error}`, 'error');
      void window.ghostApi.listProxies().then(setProxies);
    });

    const pollTelemetry = () => {
      void window.ghostApi.getSystemTelemetry().then(setTelemetry).catch(() => {});
    };
    pollTelemetry();
    const telemetryTimer = setInterval(pollTelemetry, 3000);

    return () => {
      unsubRun();
      unsubLog();
      unsubRobot();
      unsubSync();
      unsubKernel();
      unsubAuth();
      unsubUpdater();
      unsubProxyAlert();
      clearInterval(telemetryTimer);
    };
  }, [loadAll, toast]);

  const runningMap = useMemo(
    () => new Map(runningProfiles.map((r) => [r.profileId, r])),
    [runningProfiles]
  );

  // --- Profile Handlers ---
  const handleSaveProfile = async (input: ProfileInput, editingId?: string) => {
    try {
      if (editingId) {
        await window.ghostApi.updateProfile(editingId, input);
        toast(`Updated profile "${input.name}"`, 'success');
      } else {
        await window.ghostApi.createProfile(input);
        toast(`Created profile "${input.name}"`, 'success');
      }
      setProfiles(await window.ghostApi.listProfiles());
    } catch (err) {
      handleActionError(err);
    }
  };

  const handleBulkEditApply = async (input: BulkEditInput) => {
    try {
      const res = await window.ghostApi.bulkEditProfiles(input);
      setProfiles(await window.ghostApi.listProfiles());
      toast(`Updated ${res.updated} profile(s)`, 'success');
    } catch (err) {
      handleActionError(err);
    }
  };

  const handleCloneProfile = async (profileId: string) => {
    try {
      const cloned = await window.ghostApi.cloneProfile(profileId);
      setProfiles(await window.ghostApi.listProfiles());
      toast(`Cloned "${cloned.name}" with fresh fingerprint seeds`, 'success');
    } catch (err) {
      handleActionError(err);
    }
  };

  const handleDeleteProfiles = async (ids: string[]) => {
    await Promise.all(ids.map((id) => window.ghostApi.deleteProfile(id)));
    const [active, trashed] = await Promise.all([
      window.ghostApi.listProfiles(),
      window.ghostApi.listTrashedProfiles(),
    ]);
    setProfiles(active);
    setTrashedProfiles(trashed);
    toast(`Moved ${ids.length} profile(s) to Trash (recoverable for 7 days)`, 'info');
  };

  const handleRestoreProfile = async (profileId: string) => {
    await window.ghostApi.restoreProfile(profileId);
    const [active, trashed] = await Promise.all([
      window.ghostApi.listProfiles(),
      window.ghostApi.listTrashedProfiles(),
    ]);
    setProfiles(active);
    setTrashedProfiles(trashed);
    toast('Profile restored from Trash', 'success');
  };

  const handlePermanentDelete = async (profileId: string) => {
    await window.ghostApi.permanentlyDeleteProfile(profileId);
    setTrashedProfiles(await window.ghostApi.listTrashedProfiles());
    toast('Permanently deleted profile', 'info');
  };

  const handleEmptyTrash = async () => {
    const res = await window.ghostApi.emptyTrash();
    setTrashedProfiles([]);
    toast(`Permanently removed ${res.purged} profile(s) from Trash`, 'info');
  };

  const handleBulkImportProfiles = async (items: ProfileInput[]) => {
    try {
      const created = await window.ghostApi.bulkImportProfiles(items);
      setProfiles(await window.ghostApi.listProfiles());
      toast(`Imported ${created.length} browser profiles`, 'success');
    } catch (err) {
      handleActionError(err);
    }
  };

  const handleMassCreateProfiles = async (input: MassCreateInput) => {
    try {
      const res = await window.ghostApi.massCreateProfiles(input);
      setProfiles(await window.ghostApi.listProfiles());
      toast(
        `Created ${res.created} unique workspace profiles (${input.webrtcMode === 'Disabled' ? 'WebRTC Blocked' : 'WebRTC Masked'})`,
        'success'
      );
    } catch (err) {
      handleActionError(err);
    }
  };

  const handleSaveAccountVault = async (profileId: string, vault: AccountVault | null) => {
    try {
      await window.ghostApi.saveAccountVault(profileId, vault);
      setProfiles(await window.ghostApi.listProfiles());
      toast('Encrypted Account Vault & 2FA saved', 'success');
    } catch (err) {
      handleActionError(err);
    }
  };

  const handleExportProfileBundle = async (profileId: string) => {
    try {
      const res = await window.ghostApi.exportProfileBundle(profileId);
      if (!res.canceled && res.filePath) {
        toast(`Exported encrypted bundle to ${res.filePath}`, 'success');
      }
    } catch (err) {
      handleActionError(err);
    }
  };

  const handleImportProfileBundle = async () => {
    try {
      const res = await window.ghostApi.importProfileBundle();
      if (!res.canceled && res.profile) {
        setProfiles(await window.ghostApi.listProfiles());
        toast(`Imported profile "${res.profile.name}" from .gpzip`, 'success');
      }
    } catch (err) {
      handleActionError(err);
    }
  };

  const handleLaunchProfiles = async (ids: string[]) => {
    setLaunchingIds((prev) => new Set([...prev, ...ids]));
    const delayMs = settings?.batchLaunchDelayMs ?? 1500;
    const ramLimit = settings?.ramWarningThresholdPercent ?? 85;
    try {
      for (let i = 0; i < ids.length; i++) {
        const id = ids[i];
        if (i > 0) {
          const live = await window.ghostApi.getSystemTelemetry().catch(() => null);
          if (live) {
            setTelemetry(live);
            if (live.memUsedPercent >= ramLimit) {
              toast(
                `Paused batch launch at ${i}/${ids.length}: host RAM is ${live.memUsedPercent}% (threshold ${ramLimit}%).`,
                'error'
              );
              break;
            }
          }
          if (delayMs > 0) {
            await new Promise((r) => setTimeout(r, delayMs));
          }
        }
        try {
          const info = await window.ghostApi.launchProfile(id);
          toast(
            info.cdpEnabled
              ? `Launched profile (CDP port ${info.debugPort})`
              : `Launched in Zero-CDP C++ Stealth mode`,
            'success'
          );
        } catch (err) {
          handleActionError(err);
          break;
        }
      }
      setRunningProfiles(await window.ghostApi.listRunningProfiles());
      setProxies(await window.ghostApi.listProxies());
    } finally {
      setLaunchingIds((prev) => {
        const next = new Set(prev);
        for (const id of ids) next.delete(id);
        return next;
      });
    }
  };

  const handleStopProfiles = async (ids: string[]) => {
    await Promise.all(ids.map((id) => window.ghostApi.stopProfile(id)));
    setRunningProfiles(await window.ghostApi.listRunningProfiles());
    setProfiles(await window.ghostApi.listProfiles());
    toast(`Stopped ${ids.length} browser session(s) & backed up encrypted cookies`, 'info');
  };

  const handleTileWindows = async () => {
    try {
      const res = await window.ghostApi.tileRunningWindows();
      toast(`Arranged ${res.tiled} browser window(s) into screen grid`, 'success');
    } catch (err) {
      handleActionError(err);
    }
  };

  const handleCreateGroup = async (name: string) => {
    const palette = ['#6366f1', '#10b981', '#f59e0b', '#06b6d4', '#ec4899', '#8b5cf6'];
    const color = palette[groups.length % palette.length];
    try {
      await window.ghostApi.createGroup(name, color);
      setGroups(await window.ghostApi.listGroups());
      toast(`Created group "${name}"`, 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  // --- Extension Handlers ---
  const handlePickAndAddExtension = async () => {
    try {
      const added = await window.ghostApi.pickAndAddExtension();
      if (added) {
        setExtensions(await window.ghostApi.listExtensions());
        toast(`Installed extension "${added.name}" v${added.version}`, 'success');
      }
    } catch (err) {
      handleActionError(err);
    }
  };

  const handleAddExtensionFromPath = async (sourcePath: string) => {
    try {
      const added = await window.ghostApi.addExtensionFromPath(sourcePath);
      setExtensions(await window.ghostApi.listExtensions());
      toast(`Installed extension "${added.name}" v${added.version}`, 'success');
    } catch (err) {
      handleActionError(err);
    }
  };

  const handleToggleExtension = async (id: string, enabled: boolean) => {
    await window.ghostApi.toggleExtension(id, enabled);
    setExtensions(await window.ghostApi.listExtensions());
  };

  const handleSetExtensionScope = async (
    id: string,
    scope: ExtensionScope,
    scopeIds: string[]
  ) => {
    await window.ghostApi.setExtensionScope(id, scope, scopeIds);
    setExtensions(await window.ghostApi.listExtensions());
  };

  const handleDeleteExtension = async (id: string) => {
    await window.ghostApi.deleteExtension(id);
    setExtensions(await window.ghostApi.listExtensions());
    toast('Removed extension', 'info');
  };

  // --- Cookie Robot Handler ---
  const handleRunCookieRobot = async (input: CookieRobotInput) => {
    try {
      const res = await window.ghostApi.runCookieRobot(input);
      setProfiles(await window.ghostApi.listProfiles());
      toast(
        res.ok
          ? `Cookie Robot finished warming ${input.profileIds.length} profile(s)`
          : 'Cookie Robot completed with warnings (see logs)',
        res.ok ? 'success' : 'error'
      );
    } catch (err) {
      handleActionError(err);
    }
  };

  // --- Proxy Handlers ---
  const handleSaveProxy = async (input: ProxyInput, editingId?: string) => {
    if (editingId) {
      await window.ghostApi.updateProxy(editingId, input);
      toast('Updated proxy', 'success');
    } else {
      await window.ghostApi.createProxy(input);
      toast('Added proxy (password encrypted at rest)', 'success');
    }
    setProxies(await window.ghostApi.listProxies());
  };

  const handleBulkImportProxies = async (rawLines: string, defaultProtocol: ProxyProtocol) => {
    const created = await window.ghostApi.bulkImportProxies(rawLines, defaultProtocol);
    setProxies(await window.ghostApi.listProxies());
    toast(`Imported ${created.length} proxy entries`, 'success');
  };

  const handleDeleteProxy = async (id: string) => {
    await window.ghostApi.deleteProxy(id);
    setProxies(await window.ghostApi.listProxies());
    setProfiles(await window.ghostApi.listProfiles());
    toast('Deleted proxy', 'info');
  };

  const handleCheckProxy = async (id: string) => {
    setCheckingProxyIds((prev) => new Set([...prev, id]));
    try {
      const res = await window.ghostApi.checkProxy(id);
      setProxies(await window.ghostApi.listProxies());
      if (res.ok) {
        toast(`Proxy online: ${res.externalIp} (${res.country || 'Unknown'}, ${res.latencyMs}ms)`, 'success');
      } else {
        toast(`Proxy offline: ${res.error || 'Unreachable'}`, 'error');
      }
    } finally {
      setCheckingProxyIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const handleRotateProxyIp = async (id: string) => {
    setRotatingProxyIds((prev) => new Set([...prev, id]));
    try {
      const res = await window.ghostApi.rotateProxyIp(id);
      setProxies(await window.ghostApi.listProxies());
      if (res.check.ok) {
        toast(`Rotated IP → ${res.check.externalIp} (${res.check.country || 'OK'})`, 'success');
      } else {
        toast(`Rotation triggered (HTTP ${res.responseStatus}), check failed: ${res.check.error || 'offline'}`, 'error');
      }
    } catch (err) {
      handleActionError(err);
    } finally {
      setRotatingProxyIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const handleCheckAllProxies = async () => {
    await Promise.all(proxies.map((p) => handleCheckProxy(p.id)));
  };

  // --- Settings, Cloud Sync, Team & Updater ---
  const handleSaveSettings = async (partial: Partial<AppSettings>) => {
    const next = await window.ghostApi.updateSettings(partial);
    setSettings(next);
    setKernelInfo(await window.ghostApi.getKernelInfo());
    setApiStatus(await window.ghostApi.getApiStatus());
    toast('Settings saved', 'success');
  };

  const handleDownloadKernel = async (
    flavor: 'fingerprint-chromium' | 'chrome-for-testing' = 'fingerprint-chromium'
  ) => {
    setDownloadingKernel(true);
    try {
      const info = await window.ghostApi.downloadBuiltInKernel(flavor);
      setKernelInfo(info);
      setSettings(await window.ghostApi.getSettings());
      toast(
        `${info.flavor === 'fingerprint-chromium' ? 'Fingerprint-Chromium (C++ Native)' : 'Chrome for Testing'} v${info.version} installed & activated!`,
        'success'
      );
    } catch (err) {
      toast(`Kernel download failed: ${(err as Error).message}`, 'error');
    } finally {
      setDownloadingKernel(false);
    }
  };

  const handleRemoveKernel = async () => {
    const info = await window.ghostApi.removeBuiltInKernel();
    setKernelInfo(info);
    setKernelProgress(null);
    setSettings(await window.ghostApi.getSettings());
    toast('Removed built-in browser kernel (reverted to system browser)', 'info');
  };

  const handleActivateBuiltInKernel = async () => {
    if (!kernelInfo?.executablePath) return;
    await handleSaveSettings({ chromiumBinaryPath: kernelInfo.executablePath });
  };

  const handlePushCloudSync = async () => {
    try {
      const res = await window.ghostApi.pushCloudSync();
      toast(`Encrypted & pushed ${res.pushedCount ?? 0} profile(s) to cloud`, 'success');
    } catch (err) {
      handleActionError(err);
    }
  };

  const handlePullCloudSync = async () => {
    try {
      const res = await window.ghostApi.pullCloudSync();
      setProfiles(await window.ghostApi.listProfiles());
      toast(`Pulled & decrypted ${res.pulledCount ?? 0} profile(s) from cloud`, 'success');
    } catch (err) {
      handleActionError(err);
    }
  };

  const handleInviteTeamMember = async (email: string, role: TeamRole) => {
    try {
      const member = await window.ghostApi.inviteTeamMember(email, role);
      setTeamMembers((prev) => [member, ...prev.filter((m) => m.id !== member.id)]);
      toast(`Invited ${email} as ${role}`, 'success');
    } catch (err) {
      handleActionError(err);
    }
  };

  const handleRemoveTeamMember = async (memberId: string) => {
    try {
      await window.ghostApi.removeTeamMember(memberId);
      setTeamMembers((prev) => prev.filter((m) => m.id !== memberId));
      toast('Removed team member', 'info');
    } catch (err) {
      handleActionError(err);
    }
  };

  const handleCheckForUpdates = async () => {
    try {
      const st = await window.ghostApi.checkForUpdates();
      setUpdaterStatus(st);
      toast(st.message, st.state === 'error' ? 'error' : 'info');
    } catch (err) {
      handleActionError(err);
    }
  };

  const handleInstallUpdate = async () => {
    await window.ghostApi.installDownloadedUpdate();
  };

  // --- Billing & Auth Handlers ---
  const handleLogout = async () => {
    const next = await window.ghostApi.logoutAccount();
    setAuthState(next);
    toast('Signed out', 'info');
  };

  const handleRefreshPlan = async () => {
    try {
      const next = await window.ghostApi.refreshSubscription();
      setAuthState(next);
      toast(`Synced plan: ${next.user?.plan.toUpperCase()}`, 'success');
    } catch (err) {
      handleActionError(err);
    }
  };

  const handleCheckout = async (planId: PlanId) => {
    try {
      const res = await window.ghostApi.startCheckout(planId);
      if (res.instantUpgraded) {
        setAuthState(await window.ghostApi.getAuthState());
        toast(res.message || `Upgraded to ${planId.toUpperCase()}!`, 'success');
      } else if (res.checkoutUrl) {
        toast('Opened secure checkout in your browser. Click Refresh Plan after paying.', 'info');
      }
    } catch (err) {
      handleActionError(err);
    }
  };

  const handleRedeemKey = async (key: string) => {
    try {
      const next = await window.ghostApi.redeemLicenseKey(key);
      setAuthState(next);
      toast(`License key activated! Plan upgraded to ${next.user?.plan.toUpperCase()}.`, 'success');
    } catch (err) {
      handleActionError(err);
    }
  };

  const handleCancelSubscription = async () => {
    try {
      const next = await window.ghostApi.cancelSubscription();
      setAuthState(next);
      toast('Subscription reverted to Free plan.', 'info');
    } catch (err) {
      handleActionError(err);
    }
  };

  const handleCopyText = (text: string, label: string) => {
    void navigator.clipboard.writeText(text);
    toast(`Copied ${label} to clipboard`, 'info');
  };

  if (!authState) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#0b0e14] text-slate-400 text-xs">
        Loading GhostProfile...
      </div>
    );
  }

  if (!authState.authenticated) {
    return (
      <AuthScreen
        authState={authState}
        onAuthenticated={(nextState) => {
          setAuthState(nextState);
          void loadAll();
        }}
      />
    );
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#0b0e14] text-slate-100">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onNewProfile={() => {
          setEditingProfile(null);
          setProfileModalOpen(true);
        }}
        onMassCreate={() => {
          if (authState.user && !authState.user.limits.allowMassCreate) {
            toast('Mass Create requires Starter ($9/mo), Pro, or Agency plan.', 'error');
            setActiveTab('billing');
            return;
          }
          setActiveTab('profiles');
          setMassCreateOpen(true);
        }}
        onLogout={() => void handleLogout()}
        profileCount={profiles.length}
        runningCount={runningProfiles.length}
        proxyCount={proxies.length}
        extensionCount={extensions.filter((e) => e.enabled).length}
        apiStatus={apiStatus}
        kernelInfo={kernelInfo}
        authState={authState}
        syncEnabled={syncState.enabled}
        telemetry={telemetry}
      />

      <main className="flex-1 flex flex-col overflow-hidden p-5">
        {activeTab === 'profiles' && (
          <ProfilesPage
            profiles={profiles}
            trashedProfiles={trashedProfiles}
            groups={groups}
            proxies={proxies}
            runningMap={runningMap}
            runningCount={runningProfiles.length}
            launchingIds={launchingIds}
            onCreateProfile={() => {
              setEditingProfile(null);
              setProfileModalOpen(true);
            }}
            onMassCreate={() => {
              if (authState.user && !authState.user.limits.allowMassCreate) {
                toast('Mass Create requires Starter ($9/mo), Pro, or Agency plan.', 'error');
                setActiveTab('billing');
                return;
              }
              setMassCreateOpen(true);
            }}
            onEditProfile={(p) => {
              setEditingProfile(p);
              setProfileModalOpen(true);
            }}
            onBulkEdit={(ids) => setBulkEditIds(ids)}
            onOpenCookies={(p) => setCookieProfile(p)}
            onOpenVault={(p) => setVaultProfile(p)}
            onExportBundle={(id) => void handleExportProfileBundle(id)}
            onImportBundle={() => void handleImportProfileBundle()}
            onTileWindows={() => void handleTileWindows()}
            onCloneProfile={handleCloneProfile}
            onDeleteProfiles={handleDeleteProfiles}
            onRestoreProfile={(id) => void handleRestoreProfile(id)}
            onPermanentDelete={(id) => void handlePermanentDelete(id)}
            onEmptyTrash={() => void handleEmptyTrash()}
            onLaunchProfiles={handleLaunchProfiles}
            onStopProfiles={handleStopProfiles}
            onOpenBulkImport={() => setBulkImportOpen(true)}
            onCreateGroup={handleCreateGroup}
            onCopyText={handleCopyText}
          />
        )}

        {activeTab === 'proxies' && (
          <ProxiesPage
            proxies={proxies}
            checkingIds={checkingProxyIds}
            rotatingIds={rotatingProxyIds}
            onAddProxy={() => {
              setEditingProxy(null);
              setProxyModalOpen(true);
            }}
            onEditProxy={(p) => {
              setEditingProxy(p);
              setProxyModalOpen(true);
            }}
            onDeleteProxy={handleDeleteProxy}
            onCheckProxy={handleCheckProxy}
            onRotateProxyIp={(id) => void handleRotateProxyIp(id)}
            onCheckAllProxies={handleCheckAllProxies}
          />
        )}

        {activeTab === 'extensions' && (
          <ExtensionsPage
            extensions={extensions}
            groups={groups}
            profiles={profiles}
            onPickAndAdd={handlePickAndAddExtension}
            onAddFromPath={handleAddExtensionFromPath}
            onToggle={handleToggleExtension}
            onSetScope={handleSetExtensionScope}
            onDelete={handleDeleteExtension}
          />
        )}

        {activeTab === 'automation' && (
          <AutomationPage
            profiles={profiles}
            runningProfiles={runningProfiles}
            rpaScripts={rpaScripts}
            rpaLogs={rpaLogs}
            cookieRobotLogs={cookieRobotLogs}
            syncState={syncState}
            apiStatus={apiStatus}
            onRefreshScripts={async () => setRpaScripts(await window.ghostApi.listRpaScripts())}
            onUpdateSyncState={async (s) => {
              try {
                setSyncState(await window.ghostApi.setSyncState(s));
              } catch (err) {
                handleActionError(err);
              }
            }}
            onRunCookieRobot={handleRunCookieRobot}
            onClearLogs={() => setRpaLogs([])}
            onClearCookieRobotLogs={() => setCookieRobotLogs([])}
            onCopyText={handleCopyText}
            onToast={toast}
          />
        )}

        {activeTab === 'billing' && (
          <BillingPage
            authState={authState}
            profileCount={profiles.length}
            runningCount={runningProfiles.length}
            onRefresh={handleRefreshPlan}
            onCheckout={handleCheckout}
            onRedeemKey={handleRedeemKey}
            onCancelPlan={handleCancelSubscription}
            onLogout={handleLogout}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsPage
            settings={settings}
            kernelInfo={kernelInfo}
            kernelProgress={kernelProgress}
            downloadingKernel={downloadingKernel}
            showCloudAndTeam={true}
            teamMembers={teamMembers}
            updaterStatus={updaterStatus}
            onSaveSettings={handleSaveSettings}
            onDownloadKernel={handleDownloadKernel}
            onRemoveKernel={handleRemoveKernel}
            onActivateBuiltInKernel={handleActivateBuiltInKernel}
            onPushCloudSync={handlePushCloudSync}
            onPullCloudSync={handlePullCloudSync}
            onInviteTeamMember={handleInviteTeamMember}
            onRemoveTeamMember={handleRemoveTeamMember}
            onCheckForUpdates={handleCheckForUpdates}
            onInstallUpdate={handleInstallUpdate}
          />
        )}
      </main>

      {/* Native <dialog> Modals */}
      <ProfileModal
        open={profileModalOpen}
        editingProfile={editingProfile}
        groups={groups}
        proxies={proxies}
        defaultStartupUrl={settings?.defaultStartupUrl || 'https://browserleaks.com/javascript'}
        onClose={() => setProfileModalOpen(false)}
        onSave={handleSaveProfile}
      />

      <MassCreateModal
        open={massCreateOpen}
        groups={groups}
        proxies={proxies}
        existingProfileCount={profiles.length}
        defaultStartupUrl={settings?.defaultStartupUrl || 'https://browserleaks.com/webrtc'}
        onClose={() => setMassCreateOpen(false)}
        onMassCreate={handleMassCreateProfiles}
      />

      <BulkImportModal
        open={bulkImportOpen}
        groups={groups}
        onClose={() => setBulkImportOpen(false)}
        onImport={handleBulkImportProfiles}
      />

      <BulkEditModal
        open={Boolean(bulkEditIds && bulkEditIds.length > 0)}
        profileIds={bulkEditIds ?? []}
        groups={groups}
        proxies={proxies}
        onClose={() => setBulkEditIds(null)}
        onApply={handleBulkEditApply}
      />

      <CookieModal
        open={Boolean(cookieProfile)}
        profile={cookieProfile}
        onClose={() => setCookieProfile(null)}
        onImported={(count) => {
          toast(`Imported & encrypted ${count} cookie(s)`, 'success');
          void window.ghostApi.listProfiles().then(setProfiles);
        }}
        onCopyText={handleCopyText}
      />

      <VaultModal
        open={Boolean(vaultProfile)}
        profile={vaultProfile}
        onClose={() => setVaultProfile(null)}
        onSave={handleSaveAccountVault}
        onCopyText={handleCopyText}
      />

      <ProxyModal
        open={proxyModalOpen}
        editingProxy={editingProxy}
        onClose={() => setProxyModalOpen(false)}
        onSaveSingle={handleSaveProxy}
        onBulkImport={handleBulkImportProxies}
      />

      {/* Toast Stack */}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 pointer-events-none"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto rounded-lg border px-3.5 py-2 text-xs font-medium shadow-xl backdrop-blur ${
              t.tone === 'success'
                ? 'bg-emerald-950/90 border-emerald-500/40 text-emerald-200'
                : t.tone === 'error'
                  ? 'bg-rose-950/90 border-rose-500/40 text-rose-200'
                  : 'bg-slate-900/95 border-slate-700 text-slate-200'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
};
