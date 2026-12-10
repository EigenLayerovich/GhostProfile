import { BrowserWindow, dialog, ipcMain, shell } from 'electron';
import path from 'node:path';
import type {
  AccountVault,
  AppSettings,
  BookmarkEntry,
  BulkEditInput,
  CookieRobotInput,
  ExtensionScope,
  MassCreateInput,
  OSPlatform,
  PlanId,
  ProfileInput,
  ProxyInput,
  ProxyProtocol,
  RpaAction,
  SyncState,
  TeamRole,
} from '@shared/types';
import { generateCoherentFingerprint } from '@shared/fingerprint-presets';
import { authManager } from '../auth/auth-manager';
import {
  bulkEditProfiles,
  bulkImportProfiles,
  cloneProfile,
  createProfile,
  deleteProfile,
  emptyTrash,
  getProfileById,
  listProfiles,
  listTrashedProfiles,
  massCreateProfiles,
  permanentlyDeleteProfile,
  restoreProfile,
  saveAccountVault,
  updateProfile,
} from '../db/profiles-repo';
import { createGroup, deleteGroup, listGroups, updateGroupBookmarks } from '../db/groups-repo';
import {
  bulkImportProxies,
  createProxy,
  deleteProxy,
  getProxyById,
  listProxies,
  saveProxyCheckResult,
  updateProxy,
} from '../db/proxies-repo';
import {
  addExtensionFromPath,
  deleteExtension,
  listExtensions,
  setExtensionScope,
  toggleExtension,
} from '../db/extensions-repo';
import { deleteRpaScript, listRpaScripts, saveRpaScript } from '../db/rpa-repo';
import { getSettings, updateSettings } from '../db/settings-repo';
import { checkProxyConnectivity } from '../proxy/proxy-checker';
import { proxyHealthMonitor, rotateProxyIp } from '../proxy/proxy-monitor';
import { browserManager } from '../browser/browser-launcher';
import { exportCookiesForProfile, importCookiesForProfile } from '../browser/cookie-tools';
import { exportProfileToBundle, importProfileFromBundle } from '../browser/profile-transfer';
import { tileRunningBrowserWindows } from '../browser/window-tiler';
import { getSystemTelemetry } from '../system/telemetry';
import {
  downloadBuiltInKernel,
  getBuiltInKernelInfo,
  removeBuiltInKernel,
} from '../browser/kernel-manager';
import { rpaEngine } from '../rpa/rpa-runner';
import { cookieRobot } from '../rpa/cookie-robot';
import { localApiServer } from '../api/local-api-server';
import {
  inviteTeamMember,
  listTeamMembers,
  pullCloudSync,
  pushCloudSync,
  removeTeamMember,
} from '../sync/cloud-sync';
import { appUpdater } from '../updater';

function broadcast(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send(channel, payload);
    }
  }
}

export function registerIpcHandlers(): void {
  appUpdater.init();

  // Push events from main engines to renderer
  browserManager.on('running-changed', (running) => {
    broadcast('ghost:running-changed', running);
  });
  rpaEngine.on('rpa-log', (log) => {
    broadcast('ghost:rpa-log', log);
  });
  cookieRobot.on('log', (log) => {
    broadcast('ghost:cookie-robot-log', log);
  });
  rpaEngine.on('sync-changed', (state) => {
    broadcast('ghost:sync-changed', state);
  });
  authManager.on('auth-changed', (state) => {
    broadcast('ghost:auth-changed', state);
  });
  appUpdater.on('status-changed', (status) => {
    broadcast('ghost:updater-status', status);
  });
  proxyHealthMonitor.on('alert', (alert) => {
    broadcast('ghost:proxy-health-alert', alert);
  });
  proxyHealthMonitor.configure();

  // --- Auth & Subscription Billing ---
  ipcMain.handle('auth:getState', () => authManager.getState());
  ipcMain.handle('auth:setServerUrl', (_e, url: string) => authManager.setServerUrl(url));
  ipcMain.handle('auth:register', (_e, input: { email: string; password: string; name?: string }) =>
    authManager.register(input)
  );
  ipcMain.handle('auth:login', (_e, input: { email: string; password: string }) =>
    authManager.login(input)
  );
  ipcMain.handle('auth:logout', () => authManager.logout());
  ipcMain.handle('auth:refresh', () => authManager.refreshSubscription());
  ipcMain.handle('billing:checkout', (_e, planId: PlanId) => authManager.startCheckout(planId));
  ipcMain.handle('billing:redeemKey', (_e, key: string) => authManager.redeemLicenseKey(key));
  ipcMain.handle('billing:cancel', () => authManager.cancelSubscription());

  // --- Profiles & Trash ---
  ipcMain.handle('profiles:list', () => listProfiles());
  ipcMain.handle('profiles:listTrashed', () => listTrashedProfiles());
  ipcMain.handle('profiles:get', (_e, id: string) => getProfileById(id));
  ipcMain.handle('profiles:create', (_e, input: ProfileInput) => {
    authManager.assertCanCreateProfiles(1);
    return createProfile(input);
  });
  ipcMain.handle('profiles:update', (_e, id: string, input: Partial<ProfileInput>) =>
    updateProfile(id, input)
  );
  ipcMain.handle('profiles:saveVault', (_e, profileId: string, vault: AccountVault | null) =>
    saveAccountVault(profileId, vault)
  );
  ipcMain.handle('profiles:exportBundle', async (_e, profileId: string, passphrase?: string) => {
    const profile = getProfileById(profileId);
    if (!profile) throw new Error(`Profile not found: ${profileId}`);
    const safeName = profile.name.replace(/[^a-z0-9-_]+/gi, '_');
    const res = await dialog.showSaveDialog({
      title: `Export Encrypted Profile Bundle — ${profile.name}`,
      defaultPath: `${safeName}.gpzip`,
      filters: [{ name: 'GhostProfile Bundle (*.gpzip)', extensions: ['gpzip'] }],
    });
    if (res.canceled || !res.filePath) return { canceled: true };
    exportProfileToBundle(profileId, res.filePath, passphrase);
    return { canceled: false, filePath: res.filePath };
  });
  ipcMain.handle('profiles:importBundle', async (_e, passphrase?: string) => {
    authManager.assertCanCreateProfiles(1);
    const res = await dialog.showOpenDialog({
      title: 'Import Encrypted GhostProfile Bundle (.gpzip)',
      properties: ['openFile'],
      filters: [{ name: 'GhostProfile Bundle (*.gpzip)', extensions: ['gpzip'] }],
    });
    if (res.canceled || res.filePaths.length === 0) return { canceled: true };
    const imported = importProfileFromBundle(res.filePaths[0], passphrase);
    return { canceled: false, profile: imported };
  });
  ipcMain.handle('profiles:bulkEdit', (_e, input: BulkEditInput) => bulkEditProfiles(input));
  ipcMain.handle('profiles:clone', (_e, id: string) => {
    authManager.assertCanCreateProfiles(1);
    return cloneProfile(id);
  });
  ipcMain.handle('profiles:delete', async (_e, id: string) => {
    await browserManager.stopProfile(id).catch(() => {});
    return { deleted: deleteProfile(id) };
  });
  ipcMain.handle('profiles:restore', (_e, id: string) => {
    authManager.assertCanCreateProfiles(1);
    return { restored: restoreProfile(id) };
  });
  ipcMain.handle('profiles:permanentDelete', async (_e, id: string) => {
    await browserManager.stopProfile(id).catch(() => {});
    const deleted = permanentlyDeleteProfile(id);
    if (deleted) browserManager.deleteProfileUserData(id);
    return { deleted };
  });
  ipcMain.handle('profiles:emptyTrash', () => {
    const purgedIds = emptyTrash();
    for (const id of purgedIds) {
      browserManager.deleteProfileUserData(id);
    }
    return { purged: purgedIds.length };
  });
  ipcMain.handle('profiles:bulkImport', (_e, items: ProfileInput[]) => {
    authManager.assertCanCreateProfiles(items.length);
    return bulkImportProfiles(items);
  });
  ipcMain.handle('profiles:massCreate', (_e, input: MassCreateInput) => {
    authManager.assertCanMassCreate(input.count);
    return massCreateProfiles(input);
  });
  ipcMain.handle('profiles:generateFingerprint', (_e, os?: OSPlatform, seed?: number) =>
    generateCoherentFingerprint(os, seed)
  );

  // --- Cookies ---
  ipcMain.handle('cookies:import', (_e, profileId: string, rawText: string) =>
    importCookiesForProfile(profileId, rawText)
  );
  ipcMain.handle('cookies:export', (_e, profileId: string, format: 'json' | 'netscape') =>
    exportCookiesForProfile(profileId, format)
  );

  // --- Extensions ---
  ipcMain.handle('extensions:list', () => listExtensions());
  ipcMain.handle('extensions:pickAndAdd', async () => {
    const res = await dialog.showOpenDialog({
      title: 'Select Unpacked Chrome Extension Folder or .zip / .crx',
      properties: ['openDirectory', 'openFile'],
      filters: [{ name: 'Chrome Extension Archive', extensions: ['zip', 'crx'] }],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return addExtensionFromPath(res.filePaths[0]);
  });
  ipcMain.handle('extensions:addFromPath', (_e, sourcePath: string) =>
    addExtensionFromPath(sourcePath)
  );
  ipcMain.handle('extensions:toggle', (_e, id: string, enabled: boolean) =>
    toggleExtension(id, enabled)
  );
  ipcMain.handle(
    'extensions:setScope',
    (_e, id: string, scope: ExtensionScope, scopeIds: string[]) =>
      setExtensionScope(id, scope, scopeIds)
  );
  ipcMain.handle('extensions:delete', (_e, id: string) => ({ deleted: deleteExtension(id) }));

  // --- Groups ---
  ipcMain.handle('groups:list', () => listGroups());
  ipcMain.handle('groups:create', (_e, name: string, color: string) => createGroup(name, color));
  ipcMain.handle('groups:updateBookmarks', (_e, id: string, bookmarks: BookmarkEntry[]) =>
    updateGroupBookmarks(id, bookmarks)
  );
  ipcMain.handle('groups:delete', (_e, id: string) => ({ deleted: deleteGroup(id) }));

  // --- Proxies ---
  ipcMain.handle('proxies:list', () => listProxies());
  ipcMain.handle('proxies:create', (_e, input: ProxyInput) => createProxy(input));
  ipcMain.handle('proxies:update', (_e, id: string, input: Partial<ProxyInput>) =>
    updateProxy(id, input)
  );
  ipcMain.handle('proxies:delete', (_e, id: string) => ({ deleted: deleteProxy(id) }));
  ipcMain.handle('proxies:bulkImport', (_e, rawLines: string, defaultProtocol?: ProxyProtocol) =>
    bulkImportProxies(rawLines, defaultProtocol)
  );
  ipcMain.handle('proxies:check', async (_e, id: string) => {
    const proxy = getProxyById(id);
    if (!proxy) throw new Error(`Proxy not found: ${id}`);
    const result = await checkProxyConnectivity(proxy, proxy.id);
    saveProxyCheckResult(proxy.id, result);
    return result;
  });
  ipcMain.handle('proxies:rotate', (_e, id: string) => rotateProxyIp(id));
  ipcMain.handle('proxies:checkDirect', async (_e, input: ProxyInput) =>
    checkProxyConnectivity(input)
  );
  ipcMain.handle('proxies:applyGeoToProfile', (_e, profileId: string, proxyId: string) => {
    const profile = getProfileById(profileId);
    const proxy = getProxyById(proxyId);
    if (!profile) throw new Error(`Profile not found: ${profileId}`);
    if (!proxy) throw new Error(`Proxy not found: ${proxyId}`);

    const updatedFp = {
      ...profile.fingerprint,
      timezone: proxy.timezone || profile.fingerprint.timezone,
      geolocationLat: proxy.latitude ?? profile.fingerprint.geolocationLat,
      geolocationLon: proxy.longitude ?? profile.fingerprint.geolocationLon,
      webrtcPublicIp:
        proxy.externalIp && profile.fingerprint.webrtcMode === 'Altered'
          ? proxy.externalIp
          : profile.fingerprint.webrtcPublicIp,
    };
    return updateProfile(profileId, { proxyId, fingerprint: updatedFp });
  });

  // --- Browser Lifecycle & Tiler ---
  ipcMain.handle(
    'browser:launch',
    (
      _e,
      profileId: string,
      options?: { headless?: boolean; startUrl?: string; enableCdp?: boolean; skipProxyCheck?: boolean }
    ) => {
      authManager.assertCanLaunchBrowser(profileId);
      return browserManager.launchProfile(profileId, options);
    }
  );
  ipcMain.handle('browser:stop', async (_e, profileId: string) => ({
    stopped: await browserManager.stopProfile(profileId),
  }));
  ipcMain.handle('browser:listRunning', () => browserManager.listRunning());
  ipcMain.handle('browser:tileWindows', () => tileRunningBrowserWindows());

  // --- RPA, Cookie Robot & Synchronizer ---
  ipcMain.handle('rpa:listScripts', () => listRpaScripts());
  ipcMain.handle(
    'rpa:saveScript',
    (_e, script: { id?: string; name: string; description: string; actions: RpaAction[] }) =>
      saveRpaScript(script)
  );
  ipcMain.handle('rpa:deleteScript', (_e, id: string) => ({ deleted: deleteRpaScript(id) }));
  ipcMain.handle('rpa:runScript', (_e, scriptId: string, profileIds: string[]) => {
    authManager.assertCanUseRpaAndSync();
    return rpaEngine.runScript(scriptId, profileIds);
  });
  ipcMain.handle('rpa:runCookieRobot', (_e, input: CookieRobotInput) => {
    authManager.assertCanUseRpaAndSync();
    return cookieRobot.run(input);
  });
  ipcMain.handle('rpa:getSyncState', () => rpaEngine.getSyncState());
  ipcMain.handle('rpa:setSyncState', (_e, state: SyncState) => {
    if (state.enabled) {
      authManager.assertCanUseRpaAndSync();
    }
    return rpaEngine.setSyncState(state);
  });

  // --- Cloud Sync, Team & Auto-Updater ---
  ipcMain.handle('sync:push', () => pushCloudSync());
  ipcMain.handle('sync:pull', () => pullCloudSync());
  ipcMain.handle('team:list', () => listTeamMembers());
  ipcMain.handle('team:invite', (_e, email: string, role: TeamRole) => inviteTeamMember(email, role));
  ipcMain.handle('team:remove', (_e, memberId: string) => removeTeamMember(memberId));
  ipcMain.handle('updater:status', () => appUpdater.getStatus());
  ipcMain.handle('updater:check', () => appUpdater.checkForUpdates());
  ipcMain.handle('updater:install', () => appUpdater.installDownloadedUpdate());

  // --- Settings & System ---
  ipcMain.handle('settings:get', () => getSettings());
  ipcMain.handle('settings:update', async (_e, partial: Partial<AppSettings>) => {
    const updated = updateSettings(partial);
    proxyHealthMonitor.configure();
    if (updated.localApiEnabled) {
      await localApiServer.start(updated.localApiPort).catch(() => {});
    } else {
      await localApiServer.stop().catch(() => {});
    }
    return updated;
  });
  ipcMain.handle('system:telemetry', () =>
    getSystemTelemetry(browserManager.listRunning().length)
  );
  ipcMain.handle('kernel:info', () => getBuiltInKernelInfo());
  ipcMain.handle(
    'kernel:download',
    (_e, flavor?: 'fingerprint-chromium' | 'chrome-for-testing') =>
      downloadBuiltInKernel((progress) => {
        broadcast('ghost:kernel-progress', progress);
      }, flavor)
  );
  ipcMain.handle('kernel:remove', () => removeBuiltInKernel());
  ipcMain.handle('api:status', () => localApiServer.getStatus());
  ipcMain.handle('system:openDataFolder', async (_e, profileId?: string) => {
    const settings = getSettings();
    const target = profileId
      ? path.join(settings.profilesDataDir, profileId)
      : settings.profilesDataDir;
    await shell.openPath(target);
  });
}
