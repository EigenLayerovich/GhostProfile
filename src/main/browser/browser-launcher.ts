import { ChildProcess, spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import puppeteer, { type Browser, type Page, type Target } from 'puppeteer-core';
import type { FingerprintConfig, KernelFlavor, ProfileRecord, RunningProfileInfo } from '@shared/types';
import {
  getProfileById,
  loadEncryptedCookies,
  markProfileOpened,
  saveEncryptedCookies,
} from '../db/profiles-repo';
import { getGroupById } from '../db/groups-repo';
import { getProxyById, saveProxyCheckResult } from '../db/proxies-repo';
import { getSettings } from '../db/settings-repo';
import { type ActiveProxyBridge, createLocalProxyBridge } from '../proxy/proxy-bridge';
import { checkProxyConnectivity } from '../proxy/proxy-checker';
import { resolveChromiumBinary } from './chromium-finder';
import { detectKernelFlavor } from './kernel-manager';
import {
  applyFingerprintToCdpSession,
  buildChromiumLaunchArgs,
  writeChromiumBookmarks,
} from './fingerprint-injector';
import { extractZeroCdpChromiumCookies } from './zero-cdp-cookies';

export interface ActiveBrowserSession {
  info: RunningProfileInfo;
  profile: ProfileRecord;
  effectiveFingerprint: FingerprintConfig;
  browser: Browser | null; // null in Zero-CDP Native C++ Stealth mode!
  process: ChildProcess;
  proxyBridge: ActiveProxyBridge | null;
  patchedTargets: WeakSet<Target>;
}

const recentlyAllocatedPorts = new Set<number>();

async function getFreePort(): Promise<number> {
  for (let attempt = 0; attempt < 15; attempt++) {
    const port = await new Promise<number>((resolve, reject) => {
      const srv = net.createServer();
      srv.unref();
      srv.on('error', reject);
      srv.listen(0, '127.0.0.1', () => {
        const addr = srv.address();
        const p = typeof addr === 'object' && addr ? addr.port : 0;
        srv.close(() => resolve(p));
      });
    });
    if (port > 0 && !recentlyAllocatedPorts.has(port)) {
      recentlyAllocatedPorts.add(port);
      setTimeout(() => recentlyAllocatedPorts.delete(port), 15000).unref();
      return port;
    }
  }
  throw new Error('Failed to allocate a unique local CDP debugging port');
}

async function waitForDevToolsWsEndpoint(port: number, timeoutMs = 15000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  let lastErr = '';

  while (Date.now() < deadline) {
    try {
      const wsUrl = await new Promise<string>((resolve, reject) => {
        const req = http.get(`http://127.0.0.1:${port}/json/version`, (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => {
            try {
              const json = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
                webSocketDebuggerUrl?: string;
              };
              if (json.webSocketDebuggerUrl) return resolve(json.webSocketDebuggerUrl);
              reject(new Error('Missing webSocketDebuggerUrl'));
            } catch (err) {
              reject(err);
            }
          });
        });
        req.on('error', reject);
        req.setTimeout(1500, () => req.destroy(new Error('DevTools endpoint timeout')));
      });
      return wsUrl;
    } catch (err) {
      lastErr = (err as Error).message;
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  throw new Error(`Timed out waiting for Chromium DevTools on port ${port}: ${lastErr}`);
}

class BrowserManager extends EventEmitter {
  private sessions = new Map<string, ActiveBrowserSession>();
  private launching = new Set<string>();

  listRunning(): RunningProfileInfo[] {
    return Array.from(this.sessions.values()).map((s) => s.info);
  }

  getSession(profileId: string): ActiveBrowserSession | undefined {
    return this.sessions.get(profileId);
  }

  isRunning(profileId: string): boolean {
    return this.sessions.has(profileId);
  }

  private emitRunningChanged(): void {
    this.emit('running-changed', this.listRunning());
  }

  private async attachFingerprintToTarget(
    target: Target,
    session: {
      profile: ProfileRecord;
      effectiveFingerprint: FingerprintConfig;
      patchedTargets: WeakSet<Target>;
      kernelFlavor: KernelFlavor;
    }
  ): Promise<void> {
    if (session.patchedTargets.has(target)) return;
    const type = String(target.type());
    if (type !== 'page' && type !== 'iframe' && type !== 'webview') return;

    session.patchedTargets.add(target);

    // On Fingerprint-Chromium, C++ natively handles navigator, Canvas, WebGL, Audio, Fonts,
    // ClientRects, GPU, and Timezone across Main Thread + Web Workers. Skip JS prototype overrides!
    if (session.kernelFlavor === 'fingerprint-chromium') {
      try {
        const fp = session.effectiveFingerprint;
        if (typeof fp.geolocationLat === 'number' && typeof fp.geolocationLon === 'number') {
          const cdp = await target.createCDPSession();
          await cdp
            .send('Emulation.setGeolocationOverride', {
              latitude: fp.geolocationLat,
              longitude: fp.geolocationLon,
              accuracy: 25,
            })
            .catch(() => {});
        }
      } catch {}
      return;
    }

    try {
      const cdp = await target.createCDPSession();
      await applyFingerprintToCdpSession(cdp, {
        profileId: session.profile.id,
        fingerprint: session.effectiveFingerprint,
      });
    } catch {
      // Target may have closed before CDP attached
    }
  }

  async launchProfile(
    profileId: string,
    options: {
      headless?: boolean;
      startUrl?: string;
      enableCdp?: boolean;
      skipProxyCheck?: boolean;
    } = {}
  ): Promise<RunningProfileInfo> {
    const existing = this.sessions.get(profileId);
    if (existing) {
      return existing.info;
    }
    if (this.launching.has(profileId)) {
      throw new Error(`Profile ${profileId} is already launching`);
    }

    const profile = getProfileById(profileId);
    if (!profile || profile.deletedAt) {
      throw new Error(`Profile not found: ${profileId}`);
    }

    this.launching.add(profileId);
    let proxyBridge: ActiveProxyBridge | null = null;
    let childProc: ChildProcess | null = null;

    try {
      const settings = getSettings();
      const executablePath = resolveChromiumBinary(settings.chromiumBinaryPath);
      const kernelFlavor = detectKernelFlavor(executablePath);
      const userDataDir = path.join(settings.profilesDataDir, profile.id);
      fs.mkdirSync(userDataDir, { recursive: true });

      // Inject Group default bookmarks + Profile bookmarks natively into Chromium Bookmarks bar
      const groupBookmarks = profile.groupId ? getGroupById(profile.groupId)?.defaultBookmarks ?? [] : [];
      const mergedBookmarks = [...groupBookmarks, ...(profile.bookmarks || [])];
      if (mergedBookmarks.length > 0) {
        try {
          writeChromiumBookmarks(userDataDir, mergedBookmarks);
        } catch {}
      }

      // Resolve effective fingerprint & fail-safe verify assigned proxy before launch
      const effectiveFingerprint: FingerprintConfig = { ...profile.fingerprint };
      if (profile.proxyId) {
        let proxy = getProxyById(profile.proxyId);
        if (proxy) {
          if (settings.verifyProxyBeforeLaunch && !options.skipProxyCheck) {
            const check = await checkProxyConnectivity(proxy, proxy.id);
            const updated = saveProxyCheckResult(proxy.id, check);
            if (!check.ok) {
              throw new Error(
                `PROXY_OFFLINE: Proxy ${proxy.host}:${proxy.port} is unreachable (${check.error || 'connection failed'}). Launch blocked to protect your real IP.`
              );
            }
            if (updated) proxy = updated;
          }

          proxyBridge = await createLocalProxyBridge(proxy);
          if (profile.autoMatchProxyGeo) {
            if (proxy.timezone) effectiveFingerprint.timezone = proxy.timezone;
            if (typeof proxy.latitude === 'number' && typeof proxy.longitude === 'number') {
              effectiveFingerprint.geolocationLat = proxy.latitude;
              effectiveFingerprint.geolocationLon = proxy.longitude;
            }
            if (proxy.externalIp && effectiveFingerprint.webrtcMode === 'Altered') {
              effectiveFingerprint.webrtcPublicIp = proxy.externalIp;
            }
          }
        }
      }

      // Zero-CDP Stealth Mode:
      // Active by default on Fingerprint-Chromium unless caller explicitly requested CDP (API/RPA/Sync)
      const useZeroCdpStealth =
        kernelFlavor === 'fingerprint-chromium' &&
        settings.stealthNoCdpMode &&
        options.enableCdp !== true;

      const targetUrl = options.startUrl ?? profile.startupUrl ?? settings.defaultStartupUrl;

      // On Fingerprint-Chromium (C++ native), C++ handles all fingerprint spoofing natively via CLI flags.
      // Even in CDP Automation mode, we do NOT hold an internal Puppeteer connection open — avoiding
      // Runtime.enable conflicts and giving external Playwright/Puppeteer/RPA clients clean CDP access!
      if (kernelFlavor === 'fingerprint-chromium') {
        const debugPort = useZeroCdpStealth ? null : await getFreePort();
        const args = buildChromiumLaunchArgs({
          profileId: profile.id,
          groupId: profile.groupId,
          fingerprint: effectiveFingerprint,
          userDataDir,
          debugPort,
          kernelFlavor,
          proxyServerUrl: proxyBridge?.localUrl ?? null,
          headless: options.headless,
        });

        if (targetUrl && targetUrl !== 'about:blank') {
          args.push(targetUrl);
        }

        childProc = spawn(executablePath, args, {
          detached: false,
          stdio: 'ignore',
        });

        const wsEndpoint =
          debugPort !== null ? await waitForDevToolsWsEndpoint(debugPort, 20000) : null;

        const info: RunningProfileInfo = {
          profileId: profile.id,
          pid: childProc.pid ?? null,
          debugPort,
          wsEndpoint,
          cdpEnabled: debugPort !== null,
          kernelFlavor,
          userDataDir,
          proxyBridgeUrl: proxyBridge?.localUrl ?? null,
          startedAt: new Date().toISOString(),
          executablePath,
        };

        const activeSession: ActiveBrowserSession = {
          info,
          profile,
          effectiveFingerprint,
          browser: null,
          process: childProc,
          proxyBridge,
          patchedTargets: new WeakSet<Target>(),
        };

        this.sessions.set(profile.id, activeSession);
        markProfileOpened(profile.id);
        this.emitRunningChanged();

        childProc.once('exit', () => {
          void this.cleanupSession(profile.id, false);
        });

        return info;
      }

      // --- Stock Chrome / Chrome for Testing Mode (CDP + Pre-Document JS Fingerprint Injection) ---
      const debugPort = await getFreePort();
      const args = buildChromiumLaunchArgs({
        profileId: profile.id,
        groupId: profile.groupId,
        fingerprint: effectiveFingerprint,
        userDataDir,
        debugPort,
        kernelFlavor,
        proxyServerUrl: proxyBridge?.localUrl ?? null,
        headless: options.headless,
      });

      args.push('about:blank');

      childProc = spawn(executablePath, args, {
        detached: false,
        stdio: 'ignore',
      });

      const wsEndpoint = await waitForDevToolsWsEndpoint(debugPort, 20000);
      const browser = await puppeteer.connect({
        browserWSEndpoint: wsEndpoint,
        defaultViewport: null,
      });

      const patchedTargets = new WeakSet<Target>();
      const sessionMeta = { profile, effectiveFingerprint, patchedTargets, kernelFlavor };

      browser.on('targetcreated', (target) => {
        void this.attachFingerprintToTarget(target, sessionMeta);
      });

      const targets = browser.targets();
      for (const t of targets) {
        await this.attachFingerprintToTarget(t, sessionMeta);
      }

      const pages = await browser.pages();
      const primaryPage: Page = pages[0] || (await browser.newPage());
      await this.attachFingerprintToTarget(primaryPage.target(), sessionMeta);

      if (settings.encryptSessionBackups) {
        const savedCookies = loadEncryptedCookies(profile.id);
        if (Array.isArray(savedCookies) && savedCookies.length > 0) {
          try {
            const cdp = await primaryPage.createCDPSession();
            await cdp.send('Network.setCookies', {
              cookies: savedCookies as never[],
            });
          } catch {}
        }
      }

      if (targetUrl && targetUrl !== 'about:blank') {
        void primaryPage.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
      }

      const info: RunningProfileInfo = {
        profileId: profile.id,
        pid: childProc.pid ?? null,
        debugPort,
        wsEndpoint,
        cdpEnabled: true,
        kernelFlavor,
        userDataDir,
        proxyBridgeUrl: proxyBridge?.localUrl ?? null,
        startedAt: new Date().toISOString(),
        executablePath,
      };

      const activeSession: ActiveBrowserSession = {
        info,
        profile,
        effectiveFingerprint,
        browser,
        process: childProc,
        proxyBridge,
        patchedTargets,
      };

      this.sessions.set(profile.id, activeSession);
      markProfileOpened(profile.id);
      this.emitRunningChanged();

      const onClosed = () => {
        void this.cleanupSession(profile.id, false);
      };
      browser.once('disconnected', onClosed);
      childProc.once('exit', onClosed);

      return info;
    } catch (err) {
      if (proxyBridge) {
        await proxyBridge.close().catch(() => {});
      }
      if (childProc && !childProc.killed) {
        try {
          childProc.kill();
        } catch {}
      }
      throw err;
    } finally {
      this.launching.delete(profileId);
    }
  }

  async stopProfile(profileId: string): Promise<boolean> {
    const session = this.sessions.get(profileId);
    if (!session) return false;

    // Backup encrypted cookies into SQLite when CDP is active (Zero-CDP persists directly in --user-data-dir)
    if (session.browser) {
      try {
        const settings = getSettings();
        if (settings.encryptSessionBackups) {
          const pages = await session.browser.pages();
          if (pages.length > 0) {
            const cdp = await pages[0].createCDPSession();
            const { cookies } = (await cdp.send('Network.getAllCookies')) as { cookies: unknown[] };
            if (Array.isArray(cookies)) {
              saveEncryptedCookies(profileId, cookies);
            }
          }
        }
      } catch {}
    }

    await this.cleanupSession(profileId, true);
    return true;
  }

  private async cleanupSession(profileId: string, closeBrowser: boolean): Promise<void> {
    const session = this.sessions.get(profileId);
    if (!session) return;
    this.sessions.delete(profileId);

    if (closeBrowser) {
      if (session.browser) {
        try {
          await session.browser.close();
        } catch {
          await this.terminateChild(session.process);
        }
      } else {
        await this.terminateChild(session.process);
      }
    }

    if (session.proxyBridge) {
      await session.proxyBridge.close().catch(() => {});
    }

    // Zero-CDP Cookie Sync: read & decrypt Chromium's on-disk Network/Cookies SQLite DB
    // into GhostProfile's encrypted SQLite vault so Cookie Modal & Cloud Sync stay up to date!
    if (!session.browser) {
      try {
        const settings = getSettings();
        if (settings.encryptSessionBackups) {
          const synced = extractZeroCdpChromiumCookies(session.info.userDataDir);
          if (synced.length > 0) {
            const existing = loadEncryptedCookies(profileId) || [];
            const mergedMap = new Map<string, unknown>();
            for (const c of existing as Array<{ domain?: string; path?: string; name?: string }>) {
              mergedMap.set(`${c.domain || ''}|${c.path || '/'}|${c.name || ''}`, c);
            }
            for (const c of synced) {
              mergedMap.set(`${c.domain}|${c.path}|${c.name}`, c);
            }
            saveEncryptedCookies(profileId, Array.from(mergedMap.values()));
          }
        }
      } catch {}
    }

    this.emitRunningChanged();
  }

  private terminateChild(proc: ChildProcess): Promise<void> {
    return new Promise((resolve) => {
      try {
        if (process.platform === 'win32' && proc.pid) {
          const killer = spawn('taskkill', ['/PID', String(proc.pid), '/T', '/F'], {
            stdio: 'ignore',
            windowsHide: true,
          });
          killer.once('close', () => setTimeout(resolve, 250));
          killer.once('error', () => resolve());
          return;
        }
        if (!proc.killed) {
          proc.once('exit', () => resolve());
          proc.kill();
          setTimeout(resolve, 1000);
          return;
        }
      } catch {}
      resolve();
    });
  }

  async stopAll(): Promise<void> {
    const ids = Array.from(this.sessions.keys());
    await Promise.all(ids.map((id) => this.stopProfile(id)));
  }

  deleteProfileUserData(profileId: string): void {
    try {
      const settings = getSettings();
      const dir = path.join(settings.profilesDataDir, profileId);
      if (fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    } catch {}
  }
}

export const browserManager = new BrowserManager();
