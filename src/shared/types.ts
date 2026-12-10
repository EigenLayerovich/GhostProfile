import type { PlanId, PlanLimits } from './plans';
export type { PlanId, PlanLimits };

export type OSPlatform = 'Windows' | 'macOS' | 'Linux' | 'Android' | 'iOS';

export type WebRTCMode = 'Disabled' | 'Altered' | 'Real';

export type ProxyProtocol = 'http' | 'https' | 'socks5';

export type ProxyStatus = 'unchecked' | 'online' | 'offline';

export interface BookmarkEntry {
  name: string;
  url: string;
}

export interface AccountVault {
  platform: string;
  username: string;
  email: string;
  password: string;
  recoveryEmail: string;
  totpSecret: string;
  notes: string;
}

export interface GroupRecord {
  id: string;
  name: string;
  color: string;
  defaultBookmarks: BookmarkEntry[];
  createdAt: string;
}

export interface ProxyRecord {
  id: string;
  name: string;
  protocol: ProxyProtocol;
  host: string;
  port: number;
  username: string;
  password: string;
  rotationUrl: string;
  expiresAt: string | null;
  status: ProxyStatus;
  latencyMs: number | null;
  externalIp: string | null;
  country: string | null;
  countryCode: string | null;
  city: string | null;
  timezone: string | null;
  latitude: number | null;
  longitude: number | null;
  lastCheckedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProxyInput {
  name?: string;
  protocol: ProxyProtocol;
  host: string;
  port: number;
  username?: string;
  password?: string;
  rotationUrl?: string;
  expiresAt?: string | null;
}

export interface ProxyCheckResult {
  proxyId?: string;
  ok: boolean;
  latencyMs: number | null;
  externalIp: string | null;
  country: string | null;
  countryCode: string | null;
  city: string | null;
  timezone: string | null;
  latitude: number | null;
  longitude: number | null;
  error?: string;
}

export interface FingerprintConfig {
  os: OSPlatform;
  platform: string; // e.g., 'Win32', 'MacIntel', 'Linux x86_64', 'Linux armv8l', 'iPhone'
  userAgent: string;
  screenWidth: number;
  screenHeight: number;
  devicePixelRatio: number;
  isMobile?: boolean;
  maxTouchPoints?: number;
  timezone: string;
  locale: string;
  languages: string[];
  webrtcMode: WebRTCMode;
  webrtcPublicIp: string | null;
  canvasSeed: number;
  webglSeed: number;
  audioSeed: number;
  webglVendor: string;
  webglRenderer: string;
  hardwareConcurrency: number;
  deviceMemory: number;
  fonts: string[];
  geolocationLat: number | null;
  geolocationLon: number | null;
  doNotTrack: string | null;
}

export interface ProfileRecord {
  id: string;
  name: string;
  groupId: string | null;
  groupName?: string | null;
  groupColor?: string | null;
  tags: string[];
  notes: string;
  proxyId: string | null;
  autoMatchProxyGeo: boolean;
  fingerprint: FingerprintConfig;
  startupUrl: string;
  bookmarks: BookmarkEntry[];
  accountVault: AccountVault | null;
  hasEncryptedSession: boolean;
  deletedAt: string | null;
  lastOpenedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BulkEditInput {
  profileIds: string[];
  groupId?: string | null | '__unchanged__';
  tagsMode?: 'unchanged' | 'add' | 'replace';
  tags?: string[];
  proxyStrategy?: 'unchanged' | 'none' | 'specific' | 'round_robin' | 'round_robin_online' | 'unique_unused';
  specificProxyId?: string | null;
  startupUrl?: string;
  randomizeFingerprints?: boolean;
}

export type ExtensionScope = 'global' | 'groups' | 'profiles';

export interface ExtensionRecord {
  id: string;
  name: string;
  version: string;
  description: string;
  path: string;
  enabled: boolean;
  scope: ExtensionScope;
  scopeIds: string[];
  createdAt: string;
}

export interface SystemTelemetry {
  cpuUsagePercent: number;
  memUsedMb: number;
  memTotalMb: number;
  memUsedPercent: number;
  runningBrowsers: number;
}

export interface ProxyHealthAlert {
  proxyId: string;
  proxyName: string;
  host: string;
  port: number;
  error: string;
  timestamp: string;
}

export interface CookieRobotInput {
  profileIds: string[];
  urls: string[];
  dwellMs?: number;
  maxSitesPerProfile?: number;
  headless?: boolean;
}

export interface CookieRobotLog {
  timestamp: string;
  profileId: string;
  profileName: string;
  status: 'info' | 'success' | 'error';
  message: string;
}

export type TeamRole = 'owner' | 'admin' | 'operator' | 'viewer';

export interface TeamMemberRecord {
  id: string;
  email: string;
  role: TeamRole;
  addedAt: string;
}

export interface CloudSyncStatus {
  lastSyncedAt: string | null;
  pushedCount?: number;
  pulledCount?: number;
  cloudProfileCount?: number;
}

export interface UpdaterStatus {
  state: 'idle' | 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'error';
  currentVersion: string;
  availableVersion?: string;
  percent?: number;
  message: string;
}

export interface ProfileInput {
  name: string;
  groupId?: string | null;
  tags?: string[];
  notes?: string;
  proxyId?: string | null;
  autoMatchProxyGeo?: boolean;
  fingerprint: FingerprintConfig;
  startupUrl?: string;
  bookmarks?: BookmarkEntry[];
  accountVault?: AccountVault | null;
}

export type MassCreateOsStrategy =
  | 'mixed_win_mac'
  | 'all'
  | 'mobile_all'
  | 'Windows'
  | 'macOS'
  | 'Linux'
  | 'Android'
  | 'iOS';

export type MassCreateProxyStrategy = 'none' | 'round_robin' | 'round_robin_online' | 'unique_unused';

export interface MassCreateInput {
  count: number;
  namePrefix: string;
  startIndex?: number;
  groupId?: string | null;
  tags?: string[];
  notes?: string;
  osStrategy: MassCreateOsStrategy;
  webrtcMode: WebRTCMode;
  proxyStrategy: MassCreateProxyStrategy;
  autoMatchProxyGeo?: boolean;
  startupUrl?: string;
}

export type KernelFlavor = 'fingerprint-chromium' | 'chrome-for-testing' | 'system';

export interface RunningProfileInfo {
  profileId: string;
  pid: number | null;
  debugPort: number | null;
  wsEndpoint: string | null;
  cdpEnabled: boolean;
  kernelFlavor: KernelFlavor;
  userDataDir: string;
  proxyBridgeUrl: string | null;
  startedAt: string;
  executablePath: string;
}

export type RpaActionType = 'navigate' | 'click' | 'type' | 'wait' | 'evaluate';

export interface RpaAction {
  id: string;
  type: RpaActionType;
  selector?: string;
  value?: string;
  delayMs?: number;
}

export interface RpaScriptRecord {
  id: string;
  name: string;
  description: string;
  actions: RpaAction[];
  createdAt: string;
  updatedAt: string;
}

export interface RpaRunLog {
  timestamp: string;
  profileId: string;
  profileName: string;
  stepIndex: number;
  actionType: RpaActionType;
  status: 'info' | 'success' | 'error';
  message: string;
}

export interface SyncState {
  enabled: boolean;
  masterProfileId: string | null;
  followerProfileIds: string[];
}

export interface AppSettings {
  chromiumBinaryPath: string; // Empty = auto-detect; set custom path for Fingerprint-Chromium fork
  detectedChromiumPath: string | null;
  profilesDataDir: string;
  localApiPort: number;
  localApiEnabled: boolean;
  defaultStartupUrl: string;
  encryptSessionBackups: boolean;
  stealthNoCdpMode: boolean; // When true on Fingerprint-Chromium, launch with ZERO CDP / ZERO JS overrides
  verifyProxyBeforeLaunch: boolean; // Fail-safe: verify proxy & refresh geo/IP before opening browser
  updateFeedUrl: string;
  batchLaunchDelayMs: number; // Staggered delay between launches in batch operations
  ramWarningThresholdPercent: number; // Warn before launching when host RAM exceeds threshold
  proxyHealthCheckIntervalMin: number; // 0 = disabled; background proxy health check interval
}

export interface BuiltInKernelInfo {
  installed: boolean;
  flavor: KernelFlavor | null;
  version: string | null;
  executablePath: string | null;
  installDir: string;
  inUse: boolean;
}

export interface KernelDownloadProgress {
  stage: 'idle' | 'resolving' | 'downloading' | 'extracting' | 'ready' | 'error';
  percent: number;
  downloadedBytes: number;
  totalBytes: number;
  version?: string;
  message: string;
  executablePath?: string;
}

export interface ApiStatusInfo {
  running: boolean;
  port: number;
  baseUrl: string;
}

export interface AuthUserInfo {
  id: string;
  email: string;
  name: string;
  plan: PlanId;
  subscriptionStatus: 'active' | 'trialing' | 'past_due' | 'canceled';
  currentPeriodEnd: string | null;
  limits: PlanLimits;
}

export interface AuthState {
  authenticated: boolean;
  serverUrl: string;
  user: AuthUserInfo | null;
  billingDemoMode: boolean;
  lastSyncedAt: string | null;
}

export interface CheckoutSessionResult {
  checkoutUrl?: string;
  instantUpgraded?: boolean;
  user?: AuthUserInfo;
  message?: string;
}

export interface GhostApi {
  // Profiles
  listProfiles(): Promise<ProfileRecord[]>;
  listTrashedProfiles(): Promise<ProfileRecord[]>;
  getProfile(id: string): Promise<ProfileRecord | null>;
  createProfile(input: ProfileInput): Promise<ProfileRecord>;
  updateProfile(id: string, input: Partial<ProfileInput>): Promise<ProfileRecord>;
  saveAccountVault(profileId: string, vault: AccountVault | null): Promise<ProfileRecord>;
  exportProfileBundle(profileId: string, passphrase?: string): Promise<{ canceled: boolean; filePath?: string }>;
  importProfileBundle(passphrase?: string): Promise<{ canceled: boolean; profile?: ProfileRecord }>;
  bulkEditProfiles(input: BulkEditInput): Promise<{ updated: number }>;
  cloneProfile(id: string): Promise<ProfileRecord>;
  deleteProfile(id: string): Promise<{ deleted: boolean }>;
  restoreProfile(id: string): Promise<{ restored: boolean }>;
  permanentlyDeleteProfile(id: string): Promise<{ deleted: boolean }>;
  emptyTrash(): Promise<{ purged: number }>;
  bulkImportProfiles(items: ProfileInput[]): Promise<ProfileRecord[]>;
  massCreateProfiles(input: MassCreateInput): Promise<{ created: number; profiles: ProfileRecord[] }>;
  generateFingerprint(os?: OSPlatform, seed?: number): Promise<FingerprintConfig>;

  // Cookies
  importCookies(profileId: string, rawText: string): Promise<{ imported: number }>;
  exportCookies(profileId: string, format: 'json' | 'netscape'): Promise<{ content: string; count: number }>;

  // Extensions
  listExtensions(): Promise<ExtensionRecord[]>;
  pickAndAddExtension(): Promise<ExtensionRecord | null>;
  addExtensionFromPath(sourcePath: string): Promise<ExtensionRecord>;
  toggleExtension(id: string, enabled: boolean): Promise<ExtensionRecord>;
  setExtensionScope(id: string, scope: ExtensionScope, scopeIds: string[]): Promise<ExtensionRecord>;
  deleteExtension(id: string): Promise<{ deleted: boolean }>;

  // Groups
  listGroups(): Promise<GroupRecord[]>;
  createGroup(name: string, color: string): Promise<GroupRecord>;
  updateGroupBookmarks(id: string, bookmarks: BookmarkEntry[]): Promise<GroupRecord>;
  deleteGroup(id: string): Promise<{ deleted: boolean }>;

  // Proxies
  listProxies(): Promise<ProxyRecord[]>;
  createProxy(input: ProxyInput): Promise<ProxyRecord>;
  updateProxy(id: string, input: Partial<ProxyInput>): Promise<ProxyRecord>;
  deleteProxy(id: string): Promise<{ deleted: boolean }>;
  bulkImportProxies(rawLines: string, defaultProtocol?: ProxyProtocol): Promise<ProxyRecord[]>;
  checkProxy(id: string): Promise<ProxyCheckResult>;
  rotateProxyIp(id: string): Promise<{ rotated: boolean; responseStatus: number; check: ProxyCheckResult }>;
  checkProxyDirect(input: ProxyInput): Promise<ProxyCheckResult>;
  applyProxyGeoToProfile(profileId: string, proxyId: string): Promise<ProfileRecord>;

  // Browser Lifecycle
  launchProfile(
    profileId: string,
    options?: { headless?: boolean; startUrl?: string; enableCdp?: boolean; skipProxyCheck?: boolean }
  ): Promise<RunningProfileInfo>;
  stopProfile(profileId: string): Promise<{ stopped: boolean }>;
  listRunningProfiles(): Promise<RunningProfileInfo[]>;
  tileRunningWindows(): Promise<{ tiled: number }>;

  // RPA, Cookie Robot & Synchronizer
  listRpaScripts(): Promise<RpaScriptRecord[]>;
  saveRpaScript(script: { id?: string; name: string; description: string; actions: RpaAction[] }): Promise<RpaScriptRecord>;
  deleteRpaScript(id: string): Promise<{ deleted: boolean }>;
  runRpaScript(scriptId: string, profileIds: string[]): Promise<{ ok: boolean; logs: RpaRunLog[] }>;
  runCookieRobot(input: CookieRobotInput): Promise<{ ok: boolean; logs: CookieRobotLog[] }>;
  getSyncState(): Promise<SyncState>;
  setSyncState(state: SyncState): Promise<SyncState>;

  // Cloud Sync, Team & Auto-Updater
  pushCloudSync(): Promise<CloudSyncStatus>;
  pullCloudSync(): Promise<CloudSyncStatus>;
  listTeamMembers(): Promise<TeamMemberRecord[]>;
  inviteTeamMember(email: string, role: TeamRole): Promise<TeamMemberRecord>;
  removeTeamMember(memberId: string): Promise<{ removed: boolean }>;
  getUpdaterStatus(): Promise<UpdaterStatus>;
  checkForUpdates(): Promise<UpdaterStatus>;
  installDownloadedUpdate(): Promise<void>;

  // Settings & System
  getSettings(): Promise<AppSettings>;
  updateSettings(partial: Partial<AppSettings>): Promise<AppSettings>;
  getSystemTelemetry(): Promise<SystemTelemetry>;
  getKernelInfo(): Promise<BuiltInKernelInfo>;
  downloadBuiltInKernel(flavor?: 'fingerprint-chromium' | 'chrome-for-testing'): Promise<BuiltInKernelInfo>;
  removeBuiltInKernel(): Promise<BuiltInKernelInfo>;
  getApiStatus(): Promise<ApiStatusInfo>;
  openDataFolder(profileId?: string): Promise<void>;

  // Auth & Subscription Billing
  getAuthState(): Promise<AuthState>;
  setAuthServerUrl(serverUrl: string): Promise<AuthState>;
  registerAccount(input: { email: string; password: string; name?: string }): Promise<AuthState>;
  loginAccount(input: { email: string; password: string }): Promise<AuthState>;
  logoutAccount(): Promise<AuthState>;
  refreshSubscription(): Promise<AuthState>;
  startCheckout(planId: PlanId): Promise<CheckoutSessionResult>;
  redeemLicenseKey(key: string): Promise<AuthState>;
  cancelSubscription(): Promise<AuthState>;

  // Subscriptions
  onRunningProfilesChanged(cb: (running: RunningProfileInfo[]) => void): () => void;
  onRpaLog(cb: (log: RpaRunLog) => void): () => void;
  onCookieRobotLog(cb: (log: CookieRobotLog) => void): () => void;
  onSyncStateChanged(cb: (state: SyncState) => void): () => void;
  onKernelProgress(cb: (progress: KernelDownloadProgress) => void): () => void;
  onAuthStateChanged(cb: (state: AuthState) => void): () => void;
  onUpdaterStatus(cb: (status: UpdaterStatus) => void): () => void;
  onProxyHealthAlert(cb: (alert: ProxyHealthAlert) => void): () => void;
}
