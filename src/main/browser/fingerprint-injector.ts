import fs from 'node:fs';
import path from 'node:path';
import type { CDPSession } from 'puppeteer-core';
import type { BookmarkEntry, FingerprintConfig, KernelFlavor } from '@shared/types';
import { hashSeed } from '@shared/fingerprint-presets';
import { getDataDir } from '../db/database';
import { listEnabledExtensionPaths } from '../db/extensions-repo';

/**
 * Writes starter bookmarks (from Group defaults + Profile bookmarks) natively into
 * Chromium's `<userDataDir>/Default/Bookmarks` bar, preserving any existing user bookmarks.
 */
export function writeChromiumBookmarks(userDataDir: string, bookmarks: BookmarkEntry[]): void {
  const clean = bookmarks
    .filter((b) => b.url?.trim())
    .map((b) => ({ name: (b.name || b.url).trim(), url: b.url.trim() }));
  if (clean.length === 0) return;

  const defaultDir = path.join(userDataDir, 'Default');
  fs.mkdirSync(defaultDir, { recursive: true });
  const filePath = path.join(defaultDir, 'Bookmarks');

  type ChromeBookmarkNode = {
    date_added: string;
    id: string;
    name: string;
    type: 'url' | 'folder';
    url?: string;
    children?: ChromeBookmarkNode[];
  };

  let existingChildren: ChromeBookmarkNode[] = [];
  let rootDoc: {
    checksum?: string;
    roots: {
      bookmark_bar: ChromeBookmarkNode;
      other: ChromeBookmarkNode;
      synced: ChromeBookmarkNode;
    };
    version: number;
  } | null = null;

  if (fs.existsSync(filePath)) {
    try {
      rootDoc = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      existingChildren = rootDoc?.roots?.bookmark_bar?.children ?? [];
    } catch {
      rootDoc = null;
    }
  }

  const existingUrls = new Set(existingChildren.map((c) => c.url).filter(Boolean));
  const webkitNow = String((Date.now() + 11644473600000) * 1000);
  let nextId = existingChildren.length + 10;

  for (const bm of clean) {
    if (existingUrls.has(bm.url)) continue;
    existingUrls.add(bm.url);
    existingChildren.push({
      date_added: webkitNow,
      id: String(nextId++),
      name: bm.name,
      type: 'url',
      url: bm.url,
    });
  }

  const finalDoc = rootDoc ?? {
    version: 1,
    roots: {
      bookmark_bar: {
        children: existingChildren,
        date_added: webkitNow,
        id: '1',
        name: 'Bookmarks bar',
        type: 'folder',
      },
      other: {
        children: [],
        date_added: webkitNow,
        id: '2',
        name: 'Other bookmarks',
        type: 'folder',
      },
      synced: {
        children: [],
        date_added: webkitNow,
        id: '3',
        name: 'Mobile bookmarks',
        type: 'folder',
      },
    },
  };
  finalDoc.roots.bookmark_bar.children = existingChildren;
  delete finalDoc.checksum; // Chromium recomputes checksum safely when omitted
  fs.writeFileSync(filePath, JSON.stringify(finalDoc, null, 2), 'utf8');
}

function ensureGoogleSearchExtensionDir(): string {
  const extDir = path.join(getDataDir(), 'extensions', 'google-default-search');
  const manifestPath = path.join(extDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    fs.mkdirSync(extDir, { recursive: true });
    fs.writeFileSync(
      manifestPath,
      JSON.stringify(
        {
          manifest_version: 3,
          name: 'Google Default Search',
          version: '1.0',
          chrome_settings_overrides: {
            search_provider: {
              name: 'Google',
              keyword: 'google.com',
              search_url: 'https://www.google.com/search?q={searchTerms}',
              favicon_url: 'https://www.google.com/favicon.ico',
              suggest_url: 'https://www.google.com/complete/search?client=chrome&q={searchTerms}',
              encoding: 'UTF-8',
              is_default: true,
            },
          },
        },
        null,
        2
      ),
      'utf8'
    );
  }
  return extDir;
}

export interface InjectionPayload {
  profileId: string;
  fingerprint: FingerprintConfig;
}

/**
 * Extracts Chrome major version from a User-Agent string for coherent Client Hints.
 */
function extractChromeVersion(userAgent: string): { fullVersion: string; majorVersion: string } {
  const match = userAgent.match(/Chrome\/(\d+)\.(\d+\.\d+\.\d+)/);
  if (match) {
    return {
      majorVersion: match[1],
      fullVersion: `${match[1]}.${match[2]}`,
    };
  }
  return { majorVersion: '134', fullVersion: '134.0.0.0' };
}

/**
 * Builds CDP `Network.setUserAgentOverride` userAgentMetadata for coherent
 * Sec-CH-UA* HTTP headers and `navigator.userAgentData`.
 */
export function buildUserAgentMetadata(fp: FingerprintConfig) {
  const { majorVersion, fullVersion } = extractChromeVersion(fp.userAgent);
  const isMobile = Boolean(fp.isMobile || fp.os === 'Android' || fp.os === 'iOS');
  const platformName =
    fp.os === 'Windows'
      ? 'Windows'
      : fp.os === 'macOS'
        ? 'macOS'
        : fp.os === 'Android'
          ? 'Android'
          : fp.os === 'iOS'
            ? 'iOS'
            : 'Linux';
  const platformVersion =
    fp.os === 'Windows'
      ? '15.0.0'
      : fp.os === 'macOS'
        ? '14.6.1'
        : fp.os === 'Android'
          ? '14.0.0'
          : fp.os === 'iOS'
            ? '18.1.0'
            : '6.8.0';
  const architecture =
    isMobile || (fp.os === 'macOS' && fp.webglRenderer.includes('Apple M')) ? 'arm' : 'x86';

  return {
    brands: [
      { brand: 'Chromium', version: majorVersion },
      { brand: 'Google Chrome', version: majorVersion },
      { brand: 'Not:A-Brand', version: '24' },
    ],
    fullVersionList: [
      { brand: 'Chromium', version: fullVersion },
      { brand: 'Google Chrome', version: fullVersion },
      { brand: 'Not:A-Brand', version: '24.0.0.0' },
    ],
    fullVersion,
    platform: platformName,
    platformVersion,
    architecture,
    model: fp.os === 'Android' ? 'SM-S928B' : fp.os === 'iOS' ? 'iPhone' : '',
    mobile: isMobile,
    bitness: '64',
    wow64: false,
  };
}

/**
 * Builds Chromium CLI flags for OS-level & network-level fingerprint hardening.
 *
 * When `kernelFlavor === 'fingerprint-chromium'`, passes native C++ Blink/V8
 * `--fingerprint*` flags so Canvas, WebGL, Audio, Fonts, ClientRects, GPU,
 * Screen, CPU, RAM, Platform, and Timezone are spoofed directly in C++ across
 * Main Thread, iframes, and Web Workers — with ZERO JS prototype overrides and
 * optional ZERO-CDP launch (no `--remote-debugging-port` exposed!).
 */
export function buildChromiumLaunchArgs(params: {
  profileId: string;
  groupId?: string | null;
  fingerprint: FingerprintConfig;
  userDataDir: string;
  debugPort: number | null;
  kernelFlavor: KernelFlavor;
  proxyServerUrl?: string | null;
  headless?: boolean;
}): string[] {
  const {
    profileId,
    groupId,
    fingerprint: fp,
    userDataDir,
    debugPort,
    kernelFlavor,
    proxyServerUrl,
    headless,
  } = params;
  const primaryLang = fp.languages[0] || fp.locale || 'en-US';
  const acceptLangs = fp.languages.length ? fp.languages.join(',') : primaryLang;
  const isNativeCpp = kernelFlavor === 'fingerprint-chromium';
  const isMobile = Boolean(fp.isMobile || fp.os === 'Android' || fp.os === 'iOS');

  const args: string[] = [
    `--user-data-dir=${userDataDir}`,
    `--lang=${primaryLang}`,
    `--accept-lang=${acceptLangs}`,
    `--window-size=${isMobile ? Math.max(420, fp.screenWidth + 32) : fp.screenWidth},${isMobile ? Math.max(820, fp.screenHeight + 90) : fp.screenHeight}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-blink-features=AutomationControlled',
    '--disable-infobars',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--metrics-recording-only',
    '--password-store=basic',
    '--use-mock-keychain',
  ];

  if (isMobile) {
    args.push('--touch-events=enabled');
    args.push(`--force-device-scale-factor=${fp.devicePixelRatio || 2}`);
    args.push(`--user-agent=${fp.userAgent}`);
  }

  if (debugPort !== null) {
    args.push(`--remote-debugging-port=${debugPort}`);
  }

  if (isNativeCpp) {
    // Native C++ Blink/V8 engine-level deterministic spoofing (adryfish/fingerprint-chromium)
    // Keep within positive signed 32-bit int range (1..2147483647) for C++ base::StringToInt compatibility
    const masterSeed = ((fp.canvasSeed ^ hashSeed(profileId)) & 0x7fffffff) || 1337;
    const fpPlatform =
      fp.os === 'Windows'
        ? 'windows'
        : fp.os === 'macOS' || fp.os === 'iOS'
          ? 'macos'
          : 'linux';
    const fpPlatformVersion =
      fp.os === 'Windows' ? '15.0.0' : fp.os === 'macOS' ? '15.2.0' : '6.8.0';

    args.push(
      `--fingerprint=${masterSeed}`,
      `--fingerprint-platform=${fpPlatform}`,
      `--fingerprint-platform-version=${fpPlatformVersion}`,
      '--fingerprint-brand=Chrome',
      `--fingerprint-hardware-concurrency=${Number(fp.hardwareConcurrency) || 8}`
    );

    if (fp.timezone) {
      args.push(`--timezone=${fp.timezone}`);
    }
    if (fp.webrtcMode === 'Disabled' || fp.webrtcMode === 'Altered') {
      args.push('--disable-non-proxied-udp');
    }
  } else if (!isMobile) {
    // Stock Chrome / Chrome for Testing uses User-Agent CLI flag + CDP overrides
    args.push(`--user-agent=${fp.userAgent}`);
  }

  // Load Google Default Search override (on Ungoogled/Fingerprint-Chromium) + scoped user extensions
  const extPaths: string[] = [];
  if (isNativeCpp) {
    try {
      extPaths.push(ensureGoogleSearchExtensionDir());
    } catch {}
  }
  try {
    extPaths.push(...listEnabledExtensionPaths({ profileId, groupId: groupId ?? null }));
  } catch {}
  if (extPaths.length > 0) {
    const joined = extPaths.join(',');
    args.push(`--load-extension=${joined}`);
    args.push(`--disable-extensions-except=${joined}`);
  }

  if (proxyServerUrl) {
    args.push(`--proxy-server=${proxyServerUrl}`);
    args.push('--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1');
  }

  if (fp.webrtcMode === 'Disabled' || fp.webrtcMode === 'Altered') {
    args.push('--force-webrtc-ip-handling-policy=disable_non_proxied_udp');
    args.push('--enforce-webrtc-ip-permission-check');
  }

  if (headless) {
    args.push('--headless=new');
  }

  return args;
}

/**
 * Generates the deterministic JavaScript preload script injected via
 * `Page.addScriptToEvaluateOnNewDocument` before any page script executes.
 *
 * Uses seeded Mulberry32 PRNG derived from `profileId` + per-subsystem seeds
 * so every Canvas, WebGL, and Audio fingerprint is 100% deterministic across restarts.
 */
export function buildFingerprintInjectionScript(payload: InjectionPayload): string {
  const { profileId, fingerprint } = payload;
  const masterSeed = hashSeed(profileId);
  const uaMeta = buildUserAgentMetadata(fingerprint);

  const config = {
    profileId,
    masterSeed,
    ...fingerprint,
    uaMeta,
  };

  const serializedConfig = JSON.stringify(config);

  return `(() => {
  'use strict';
  if (window.__GHOSTPROFILE_INJECTED__) return;
  Object.defineProperty(window, '__GHOSTPROFILE_INJECTED__', {
    value: true,
    enumerable: false,
    configurable: false,
    writable: false,
  });

  const CFG = ${serializedConfig};

  // --- Deterministic PRNG (Mulberry32) ---
  function createPrng(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // --- Native Function.prototype.toString Masking ---
  const nativeToString = Function.prototype.toString;
  const maskedFns = new WeakMap();
  const proxyToString = new Proxy(nativeToString, {
    apply(target, thisArg, args) {
      if (maskedFns.has(thisArg)) {
        return maskedFns.get(thisArg);
      }
      return Reflect.apply(target, thisArg, args);
    },
  });
  Object.defineProperty(Function.prototype, 'toString', {
    value: proxyToString,
    writable: true,
    configurable: true,
  });

  function maskAsNative(fn, name) {
    const label = name || fn.name || '';
    maskedFns.set(fn, 'function ' + label + '() { [native code] }');
    return fn;
  }

  function defineGetter(obj, prop, getter) {
    if (!obj) return;
    try {
      const fn = maskAsNative(getter, 'get ' + prop);
      Object.defineProperty(obj, prop, {
        get: fn,
        enumerable: true,
        configurable: true,
      });
    } catch {}
  }

  // =========================================================================
  // 1. NAVIGATOR & CLIENT HINTS SPOOFING
  // =========================================================================
  const navProto = Navigator.prototype;
  const appVersion = CFG.userAgent.replace(/^Mozilla\\//, '');
  const languagesFrozen = Object.freeze([...(CFG.languages && CFG.languages.length ? CFG.languages : [CFG.locale || 'en-US'])]);

  defineGetter(navProto, 'webdriver', () => false);
  defineGetter(navProto, 'userAgent', () => CFG.userAgent);
  defineGetter(navProto, 'appVersion', () => appVersion);
  defineGetter(navProto, 'platform', () => CFG.platform);
  defineGetter(navProto, 'hardwareConcurrency', () => Number(CFG.hardwareConcurrency) || 8);
  defineGetter(navProto, 'deviceMemory', () => Number(CFG.deviceMemory) || 8);
  defineGetter(navProto, 'language', () => languagesFrozen[0]);
  defineGetter(navProto, 'languages', () => languagesFrozen);
  defineGetter(navProto, 'doNotTrack', () => CFG.doNotTrack ?? null);
  defineGetter(navProto, 'maxTouchPoints', () => 0);

  if (CFG.os === 'macOS') {
    defineGetter(navProto, 'vendor', () => 'Google Inc.');
  }

  // Spoof navigator.userAgentData coherently
  if ('userAgentData' in navProto || navigator.userAgentData) {
    const uaDataObj = {
      brands: CFG.uaMeta.brands.map((b) => ({ brand: b.brand, version: b.version })),
      mobile: false,
      platform: CFG.uaMeta.platform,
      getHighEntropyValues: maskAsNative(async function getHighEntropyValues(hints) {
        const result = {
          brands: CFG.uaMeta.brands,
          mobile: false,
          platform: CFG.uaMeta.platform,
        };
        if (Array.isArray(hints)) {
          for (const h of hints) {
            if (h === 'architecture') result.architecture = CFG.uaMeta.architecture;
            if (h === 'bitness') result.bitness = CFG.uaMeta.bitness;
            if (h === 'fullVersionList') result.fullVersionList = CFG.uaMeta.fullVersionList;
            if (h === 'model') result.model = CFG.uaMeta.model;
            if (h === 'platformVersion') result.platformVersion = CFG.uaMeta.platformVersion;
            if (h === 'uaFullVersion') result.uaFullVersion = CFG.uaMeta.fullVersion;
            if (h === 'wow64') result.wow64 = CFG.uaMeta.wow64;
          }
        }
        return result;
      }, 'getHighEntropyValues'),
      toJSON: maskAsNative(function toJSON() {
        return {
          brands: CFG.uaMeta.brands,
          mobile: false,
          platform: CFG.uaMeta.platform,
        };
      }, 'toJSON'),
    };
    defineGetter(navProto, 'userAgentData', () => uaDataObj);
  }

  // =========================================================================
  // 2. SCREEN & VIEWPORT METRICS SPOOFING
  // =========================================================================
  const scrProto = Screen.prototype;
  const taskbarOffset = CFG.os === 'macOS' ? 25 : 40;
  defineGetter(scrProto, 'width', () => CFG.screenWidth);
  defineGetter(scrProto, 'height', () => CFG.screenHeight);
  defineGetter(scrProto, 'availWidth', () => CFG.screenWidth);
  defineGetter(scrProto, 'availHeight', () => Math.max(400, CFG.screenHeight - taskbarOffset));
  defineGetter(scrProto, 'colorDepth', () => 24);
  defineGetter(scrProto, 'pixelDepth', () => 24);
  defineGetter(window, 'devicePixelRatio', () => Number(CFG.devicePixelRatio) || 1);

  // =========================================================================
  // 3. WEBGL VENDOR / RENDERER + DETERMINISTIC READPIXELS NOISE
  // =========================================================================
  const UNMASKED_VENDOR_WEBGL = 37445;
  const UNMASKED_RENDERER_WEBGL = 37446;

  function patchWebGLPrototype(proto) {
    if (!proto) return;
    const origGetParameter = proto.getParameter;
    if (origGetParameter) {
      proto.getParameter = maskAsNative(function getParameter(parameter) {
        if (parameter === UNMASKED_VENDOR_WEBGL) return CFG.webglVendor;
        if (parameter === UNMASKED_RENDERER_WEBGL) return CFG.webglRenderer;
        return origGetParameter.apply(this, arguments);
      }, 'getParameter');
    }

    const origReadPixels = proto.readPixels;
    if (origReadPixels) {
      proto.readPixels = maskAsNative(function readPixels(x, y, w, h, format, type, pixels) {
        const res = origReadPixels.apply(this, arguments);
        try {
          if (pixels && pixels.length && pixels instanceof Uint8Array) {
            const rng = createPrng((CFG.webglSeed ^ (w * 73856093) ^ (h * 19349663)) >>> 0);
            const step = Math.max(4, Math.floor(pixels.length / 64));
            for (let i = 0; i < pixels.length; i += step) {
              const delta = rng() > 0.5 ? 1 : -1;
              pixels[i] = Math.min(255, Math.max(0, pixels[i] + delta));
            }
          }
        } catch {}
        return res;
      }, 'readPixels');
    }
  }

  if (typeof WebGLRenderingContext !== 'undefined') patchWebGLPrototype(WebGLRenderingContext.prototype);
  if (typeof WebGL2RenderingContext !== 'undefined') patchWebGLPrototype(WebGL2RenderingContext.prototype);

  // =========================================================================
  // 4. DETERMINISTIC CANVAS NOISE (toDataURL, toBlob, getImageData)
  // =========================================================================
  function applyDeterministicCanvasNoise(imageData) {
    const data = imageData.data;
    if (!data || data.length < 4) return;
    // Seed depends ONLY on profile's canvasSeed + dimensions so same canvas = exact same hash across reloads
    const rng = createPrng((CFG.canvasSeed ^ (imageData.width * 2654435761) ^ (imageData.height * 2246822519)) >>> 0);
    const totalPixels = data.length / 4;
    const sampleCount = Math.min(totalPixels, 32);
    for (let s = 0; s < sampleCount; s++) {
      const pxIdx = Math.floor(rng() * totalPixels) * 4;
      // Only perturb non-fully-transparent pixels or subtle LSB
      const channel = Math.floor(rng() * 3);
      const idx = pxIdx + channel;
      const delta = rng() > 0.5 ? 1 : -1;
      const v = data[idx];
      data[idx] = v === 0 ? 1 : v === 255 ? 254 : v + delta;
    }
  }

  const origGetImageData = CanvasRenderingContext2D.prototype.getImageData;
  CanvasRenderingContext2D.prototype.getImageData = maskAsNative(function getImageData() {
    const img = origGetImageData.apply(this, arguments);
    try {
      applyDeterministicCanvasNoise(img);
    } catch {}
    return img;
  }, 'getImageData');

  function getNoisedCanvasClone(canvas) {
    if (!canvas || canvas.width === 0 || canvas.height === 0) return canvas;
    try {
      const clone = document.createElement('canvas');
      clone.width = canvas.width;
      clone.height = canvas.height;
      const ctx = clone.getContext('2d', { willReadFrequently: true });
      if (!ctx) return canvas;
      ctx.drawImage(canvas, 0, 0);
      const img = origGetImageData.call(ctx, 0, 0, clone.width, clone.height);
      applyDeterministicCanvasNoise(img);
      ctx.putImageData(img, 0, 0);
      return clone;
    } catch {
      return canvas;
    }
  }

  const origToDataURL = HTMLCanvasElement.prototype.toDataURL;
  HTMLCanvasElement.prototype.toDataURL = maskAsNative(function toDataURL() {
    const target = getNoisedCanvasClone(this);
    return origToDataURL.apply(target, arguments);
  }, 'toDataURL');

  const origToBlob = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = maskAsNative(function toBlob() {
    const target = getNoisedCanvasClone(this);
    return origToBlob.apply(target, arguments);
  }, 'toBlob');

  // =========================================================================
  // 5. DETERMINISTIC AUDIOBUFFER / AUDIOCONTEXT NOISE
  // =========================================================================
  if (typeof AudioBuffer !== 'undefined' && AudioBuffer.prototype.getChannelData) {
    const origGetChannelData = AudioBuffer.prototype.getChannelData;
    const patchedBuffers = new WeakSet();
    AudioBuffer.prototype.getChannelData = maskAsNative(function getChannelData(channel) {
      const data = origGetChannelData.apply(this, arguments);
      if (data && data.length && !patchedBuffers.has(data)) {
        patchedBuffers.add(data);
        const rng = createPrng((CFG.audioSeed ^ ((channel + 1) * 1597334677) ^ data.length) >>> 0);
        const step = Math.max(1, Math.floor(data.length / 100));
        for (let i = 0; i < data.length; i += step) {
          data[i] = data[i] + (rng() - 0.5) * 1e-6;
        }
      }
      return data;
    }, 'getChannelData');
  }

  if (typeof AnalyserNode !== 'undefined' && AnalyserNode.prototype.getFloatFrequencyData) {
    const origGetFloatFreq = AnalyserNode.prototype.getFloatFrequencyData;
    AnalyserNode.prototype.getFloatFrequencyData = maskAsNative(function getFloatFrequencyData(array) {
      origGetFloatFreq.apply(this, arguments);
      if (array && array.length) {
        const rng = createPrng((CFG.audioSeed ^ array.length) >>> 0);
        for (let i = 0; i < array.length; i += 8) {
          array[i] += (rng() - 0.5) * 0.0005;
        }
      }
    }, 'getFloatFrequencyData');
  }

  // =========================================================================
  // 6. INTL.DATETIMEFORMAT & LOCALE CONSISTENCY
  // =========================================================================
  if (CFG.timezone && typeof Intl !== 'undefined' && Intl.DateTimeFormat) {
    const OrigDateTimeFormat = Intl.DateTimeFormat;
    const origResolvedOptions = OrigDateTimeFormat.prototype.resolvedOptions;

    OrigDateTimeFormat.prototype.resolvedOptions = maskAsNative(function resolvedOptions() {
      const opts = origResolvedOptions.apply(this, arguments);
      if (CFG.timezone) opts.timeZone = CFG.timezone;
      if (CFG.locale) opts.locale = CFG.locale;
      return opts;
    }, 'resolvedOptions');
  }

  // =========================================================================
  // 7. FONT LIST COHERENCE (document.fonts.check)
  // =========================================================================
  if (Array.isArray(CFG.fonts) && CFG.fonts.length > 0 && document.fonts && typeof document.fonts.check === 'function') {
    const allowedFonts = new Set(CFG.fonts.map((f) => String(f).toLowerCase()));
    const origFontsCheck = document.fonts.check.bind(document.fonts);
    document.fonts.check = maskAsNative(function check(fontSpec, text) {
      try {
        const parts = String(fontSpec).split(/\\s+/);
        const familyRaw = parts.slice(1).join(' ').replace(/["']/g, '').split(',')[0].trim().toLowerCase();
        if (familyRaw && !['sans-serif', 'serif', 'monospace', 'system-ui'].includes(familyRaw)) {
          if (!allowedFonts.has(familyRaw)) return false;
        }
      } catch {}
      return origFontsCheck(fontSpec, text);
    }, 'check');
  }

  // =========================================================================
  // 8. WEBRTC IP LEAK PROTECTION
  // =========================================================================
  if (CFG.webrtcMode === 'Disabled') {
    const blockedRtc = maskAsNative(function RTCPeerConnection() {
      throw new DOMException('RTCPeerConnection is disabled by browser privacy policy', 'SecurityError');
    }, 'RTCPeerConnection');
    try {
      Object.defineProperty(window, 'RTCPeerConnection', { value: blockedRtc, configurable: true });
      Object.defineProperty(window, 'webkitRTCPeerConnection', { value: blockedRtc, configurable: true });
      Object.defineProperty(window, 'mozRTCPeerConnection', { value: blockedRtc, configurable: true });
      Object.defineProperty(window, 'RTCDataChannel', { value: undefined, configurable: true });
      if (navigator.mediaDevices && typeof navigator.mediaDevices.enumerateDevices === 'function') {
        navigator.mediaDevices.enumerateDevices = maskAsNative(async function enumerateDevices() {
          return [];
        }, 'enumerateDevices');
      }
    } catch {}
  } else if (CFG.webrtcMode === 'Altered') {
    const OrigRTC = window.RTCPeerConnection || window.webkitRTCPeerConnection;
    if (OrigRTC) {
      const localIpRegex = /\\b(?:10\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}|192\\.168\\.\\d{1,3}\\.\\d{1,3}|172\\.(?:1[6-9]|2\\d|3[01])\\.\\d{1,3}\\.\\d{1,3}|169\\.254\\.\\d{1,3}\\.\\d{1,3}|[a-f0-9-]+\\.local)\\b/gi;

      const sanitizeCandidateStr = (str) => {
        if (!str || typeof str !== 'string') return str;
        if (CFG.webrtcPublicIp) {
          return str.replace(localIpRegex, CFG.webrtcPublicIp);
        }
        return str;
      };

      const filterIceEvent = (ev, cb, ctx) => {
        if (ev && ev.candidate && ev.candidate.candidate) {
          const cand = ev.candidate.candidate;
          if ((cand.includes('typ host') || localIpRegex.test(cand)) && !CFG.webrtcPublicIp) {
            return; // Suppress host/local IP candidate completely
          }
          if (CFG.webrtcPublicIp && localIpRegex.test(cand)) {
            const cloned = new RTCIceCandidate({
              candidate: sanitizeCandidateStr(cand),
              sdpMid: ev.candidate.sdpMid,
              sdpMLineIndex: ev.candidate.sdpMLineIndex,
            });
            return cb.call(ctx, { ...ev, candidate: cloned });
          }
        }
        return cb.call(ctx, ev);
      };

      const WrappedRTC = new Proxy(OrigRTC, {
        construct(target, args) {
          const pc = Reflect.construct(target, args);
          const origAddEventListener = pc.addEventListener.bind(pc);
          pc.addEventListener = function (type, listener, options) {
            if (type === 'icecandidate' && typeof listener === 'function') {
              const wrapped = function (ev) {
                return filterIceEvent(ev, listener, this);
              };
              return origAddEventListener(type, wrapped, options);
            }
            return origAddEventListener(type, listener, options);
          };

          // Also intercept pc.onicecandidate = fn assignments (used by BrowserLeaks / WebRTC checkers)
          let userOnIce = null;
          Object.defineProperty(pc, 'onicecandidate', {
            get() {
              return userOnIce;
            },
            set(fn) {
              userOnIce = typeof fn === 'function' ? fn : null;
              origAddEventListener('icecandidate', (ev) => {
                if (userOnIce) filterIceEvent(ev, userOnIce, pc);
              });
            },
            configurable: true,
          });

          // Sanitize SDP localDescription so host IPs never leak via SDP inspection
          const descProto = Object.getOwnPropertyDescriptor(OrigRTC.prototype, 'localDescription');
          if (descProto && descProto.get) {
            Object.defineProperty(pc, 'localDescription', {
              get() {
                const desc = descProto.get.call(pc);
                if (!desc || !desc.sdp) return desc;
                const lines = desc.sdp.split('\\r\\n').filter((line) => {
                  if (line.startsWith('a=candidate:') && line.includes('typ host') && !CFG.webrtcPublicIp) {
                    return false;
                  }
                  return true;
                });
                const cleanedSdp = CFG.webrtcPublicIp
                  ? lines.map(sanitizeCandidateStr).join('\\r\\n')
                  : lines.join('\\r\\n');
                return { type: desc.type, sdp: cleanedSdp };
              },
              configurable: true,
            });
          }

          return pc;
        },
      });
      try {
        window.RTCPeerConnection = WrappedRTC;
        if ('webkitRTCPeerConnection' in window) window.webkitRTCPeerConnection = WrappedRTC;
      } catch {}
    }
  }
})();`;
}

/**
 * Applies engine-level CDP overrides + registers the deterministic preload script
 * on a given CDP session (`Page.addScriptToEvaluateOnNewDocument`).
 */
export async function applyFingerprintToCdpSession(
  cdp: CDPSession,
  payload: InjectionPayload
): Promise<void> {
  const { fingerprint: fp } = payload;
  const scriptSource = buildFingerprintInjectionScript(payload);
  const acceptLanguage = fp.languages.length ? fp.languages.join(',') : fp.locale || 'en-US';

  await cdp.send('Page.enable').catch(() => {});
  await cdp.send('Network.enable').catch(() => {});

  // 1. Pre-document JS injection
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
    source: scriptSource,
  });

  // 2. Coherent User-Agent & Client Hints (HTTP + JS)
  await cdp
    .send('Network.setUserAgentOverride', {
      userAgent: fp.userAgent,
      acceptLanguage,
      platform: fp.platform,
      userAgentMetadata: buildUserAgentMetadata(fp),
    })
    .catch(() => {});

  // 3. Timezone override at V8/ICU engine level
  if (fp.timezone) {
    await cdp
      .send('Emulation.setTimezoneOverride', {
        timezoneId: fp.timezone,
      })
      .catch(() => {});
  }

  // 4. Locale override
  if (fp.locale) {
    await cdp
      .send('Emulation.setLocaleOverride', {
        locale: fp.locale,
      })
      .catch(() => {});
  }

  // 5. Geolocation override
  if (typeof fp.geolocationLat === 'number' && typeof fp.geolocationLon === 'number') {
    await cdp
      .send('Emulation.setGeolocationOverride', {
        latitude: fp.geolocationLat,
        longitude: fp.geolocationLon,
        accuracy: 25,
      })
      .catch(() => {});
  }

  // 6. Mobile viewport + touch emulation for Android / iOS presets
  if (fp.isMobile || fp.os === 'Android' || fp.os === 'iOS') {
    await cdp
      .send('Emulation.setDeviceMetricsOverride', {
        width: fp.screenWidth,
        height: fp.screenHeight,
        deviceScaleFactor: fp.devicePixelRatio || 3,
        mobile: true,
        screenWidth: fp.screenWidth,
        screenHeight: fp.screenHeight,
      })
      .catch(() => {});
    await cdp
      .send('Emulation.setTouchEmulationEnabled', {
        enabled: true,
        maxTouchPoints: fp.maxTouchPoints ?? 5,
      })
      .catch(() => {});
  }
}
