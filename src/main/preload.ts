import { contextBridge, ipcRenderer } from 'electron';
import type {
  AuthState,
  CookieRobotLog,
  GhostApi,
  KernelDownloadProgress,
  ProxyHealthAlert,
  RunningProfileInfo,
  RpaRunLog,
  SyncState,
  UpdaterStatus,
} from '@shared/types';

const ghostApi: GhostApi = {
  // Profiles & Trash
  listProfiles: () => ipcRenderer.invoke('profiles:list'),
  listTrashedProfiles: () => ipcRenderer.invoke('profiles:listTrashed'),
  getProfile: (id) => ipcRenderer.invoke('profiles:get', id),
  createProfile: (input) => ipcRenderer.invoke('profiles:create', input),
  updateProfile: (id, input) => ipcRenderer.invoke('profiles:update', id, input),
  saveAccountVault: (profileId, vault) => ipcRenderer.invoke('profiles:saveVault', profileId, vault),
  exportProfileBundle: (profileId, passphrase) =>
    ipcRenderer.invoke('profiles:exportBundle', profileId, passphrase),
  importProfileBundle: (passphrase) => ipcRenderer.invoke('profiles:importBundle', passphrase),
  bulkEditProfiles: (input) => ipcRenderer.invoke('profiles:bulkEdit', input),
  cloneProfile: (id) => ipcRenderer.invoke('profiles:clone', id),
  deleteProfile: (id) => ipcRenderer.invoke('profiles:delete', id),
  restoreProfile: (id) => ipcRenderer.invoke('profiles:restore', id),
  permanentlyDeleteProfile: (id) => ipcRenderer.invoke('profiles:permanentDelete', id),
  emptyTrash: () => ipcRenderer.invoke('profiles:emptyTrash'),
  bulkImportProfiles: (items) => ipcRenderer.invoke('profiles:bulkImport', items),
  massCreateProfiles: (input) => ipcRenderer.invoke('profiles:massCreate', input),
  generateFingerprint: (os, seed) => ipcRenderer.invoke('profiles:generateFingerprint', os, seed),

  // Cookies
  importCookies: (profileId, rawText) => ipcRenderer.invoke('cookies:import', profileId, rawText),
  exportCookies: (profileId, format) => ipcRenderer.invoke('cookies:export', profileId, format),

  // Extensions
  listExtensions: () => ipcRenderer.invoke('extensions:list'),
  pickAndAddExtension: () => ipcRenderer.invoke('extensions:pickAndAdd'),
  addExtensionFromPath: (sourcePath) => ipcRenderer.invoke('extensions:addFromPath', sourcePath),
  toggleExtension: (id, enabled) => ipcRenderer.invoke('extensions:toggle', id, enabled),
  setExtensionScope: (id, scope, scopeIds) =>
    ipcRenderer.invoke('extensions:setScope', id, scope, scopeIds),
  deleteExtension: (id) => ipcRenderer.invoke('extensions:delete', id),

  // Groups
  listGroups: () => ipcRenderer.invoke('groups:list'),
  createGroup: (name, color) => ipcRenderer.invoke('groups:create', name, color),
  updateGroupBookmarks: (id, bookmarks) =>
    ipcRenderer.invoke('groups:updateBookmarks', id, bookmarks),
  deleteGroup: (id) => ipcRenderer.invoke('groups:delete', id),

  // Proxies
  listProxies: () => ipcRenderer.invoke('proxies:list'),
  createProxy: (input) => ipcRenderer.invoke('proxies:create', input),
  updateProxy: (id, input) => ipcRenderer.invoke('proxies:update', id, input),
  deleteProxy: (id) => ipcRenderer.invoke('proxies:delete', id),
  bulkImportProxies: (rawLines, defaultProtocol) =>
    ipcRenderer.invoke('proxies:bulkImport', rawLines, defaultProtocol),
  checkProxy: (id) => ipcRenderer.invoke('proxies:check', id),
  rotateProxyIp: (id) => ipcRenderer.invoke('proxies:rotate', id),
  checkProxyDirect: (input) => ipcRenderer.invoke('proxies:checkDirect', input),
  applyProxyGeoToProfile: (profileId, proxyId) =>
    ipcRenderer.invoke('proxies:applyGeoToProfile', profileId, proxyId),

  // Browser Lifecycle & Tiler
  launchProfile: (profileId, options) => ipcRenderer.invoke('browser:launch', profileId, options),
  stopProfile: (profileId) => ipcRenderer.invoke('browser:stop', profileId),
  listRunningProfiles: () => ipcRenderer.invoke('browser:listRunning'),
  tileRunningWindows: () => ipcRenderer.invoke('browser:tileWindows'),

  // RPA, Cookie Robot & Synchronizer
  listRpaScripts: () => ipcRenderer.invoke('rpa:listScripts'),
  saveRpaScript: (script) => ipcRenderer.invoke('rpa:saveScript', script),
  deleteRpaScript: (id) => ipcRenderer.invoke('rpa:deleteScript', id),
  runRpaScript: (scriptId, profileIds) => ipcRenderer.invoke('rpa:runScript', scriptId, profileIds),
  runCookieRobot: (input) => ipcRenderer.invoke('rpa:runCookieRobot', input),
  getSyncState: () => ipcRenderer.invoke('rpa:getSyncState'),
  setSyncState: (state) => ipcRenderer.invoke('rpa:setSyncState', state),

  // Cloud Sync, Team & Auto-Updater
  pushCloudSync: () => ipcRenderer.invoke('sync:push'),
  pullCloudSync: () => ipcRenderer.invoke('sync:pull'),
  listTeamMembers: () => ipcRenderer.invoke('team:list'),
  inviteTeamMember: (email, role) => ipcRenderer.invoke('team:invite', email, role),
  removeTeamMember: (memberId) => ipcRenderer.invoke('team:remove', memberId),
  getUpdaterStatus: () => ipcRenderer.invoke('updater:status'),
  checkForUpdates: () => ipcRenderer.invoke('updater:check'),
  installDownloadedUpdate: () => ipcRenderer.invoke('updater:install'),

  // Settings & System
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (partial) => ipcRenderer.invoke('settings:update', partial),
  getSystemTelemetry: () => ipcRenderer.invoke('system:telemetry'),
  getKernelInfo: () => ipcRenderer.invoke('kernel:info'),
  downloadBuiltInKernel: (flavor) => ipcRenderer.invoke('kernel:download', flavor),
  removeBuiltInKernel: () => ipcRenderer.invoke('kernel:remove'),
  getApiStatus: () => ipcRenderer.invoke('api:status'),
  openDataFolder: (profileId) => ipcRenderer.invoke('system:openDataFolder', profileId),

  // Auth & Subscription Billing
  getAuthState: () => ipcRenderer.invoke('auth:getState'),
  setAuthServerUrl: (serverUrl) => ipcRenderer.invoke('auth:setServerUrl', serverUrl),
  registerAccount: (input) => ipcRenderer.invoke('auth:register', input),
  loginAccount: (input) => ipcRenderer.invoke('auth:login', input),
  logoutAccount: () => ipcRenderer.invoke('auth:logout'),
  refreshSubscription: () => ipcRenderer.invoke('auth:refresh'),
  startCheckout: (planId) => ipcRenderer.invoke('billing:checkout', planId),
  redeemLicenseKey: (key) => ipcRenderer.invoke('billing:redeemKey', key),
  cancelSubscription: () => ipcRenderer.invoke('billing:cancel'),

  // Event Subscriptions
  onRunningProfilesChanged: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, data: RunningProfileInfo[]) => cb(data);
    ipcRenderer.on('ghost:running-changed', handler);
    return () => ipcRenderer.removeListener('ghost:running-changed', handler);
  },
  onRpaLog: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, data: RpaRunLog) => cb(data);
    ipcRenderer.on('ghost:rpa-log', handler);
    return () => ipcRenderer.removeListener('ghost:rpa-log', handler);
  },
  onCookieRobotLog: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, data: CookieRobotLog) => cb(data);
    ipcRenderer.on('ghost:cookie-robot-log', handler);
    return () => ipcRenderer.removeListener('ghost:cookie-robot-log', handler);
  },
  onSyncStateChanged: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, data: SyncState) => cb(data);
    ipcRenderer.on('ghost:sync-changed', handler);
    return () => ipcRenderer.removeListener('ghost:sync-changed', handler);
  },
  onKernelProgress: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, data: KernelDownloadProgress) => cb(data);
    ipcRenderer.on('ghost:kernel-progress', handler);
    return () => ipcRenderer.removeListener('ghost:kernel-progress', handler);
  },
  onAuthStateChanged: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, data: AuthState) => cb(data);
    ipcRenderer.on('ghost:auth-changed', handler);
    return () => ipcRenderer.removeListener('ghost:auth-changed', handler);
  },
  onUpdaterStatus: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, data: UpdaterStatus) => cb(data);
    ipcRenderer.on('ghost:updater-status', handler);
    return () => ipcRenderer.removeListener('ghost:updater-status', handler);
  },
  onProxyHealthAlert: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, data: ProxyHealthAlert) => cb(data);
    ipcRenderer.on('ghost:proxy-health-alert', handler);
    return () => ipcRenderer.removeListener('ghost:proxy-health-alert', handler);
  },
};

contextBridge.exposeInMainWorld('ghostApi', ghostApi);
