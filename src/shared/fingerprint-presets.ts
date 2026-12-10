import type { FingerprintConfig, OSPlatform } from './types';

/**
 * Deterministic 32-bit string hash (xmur3) + Mulberry32 PRNG.
 * Guarantees reproducible fingerprint generation & noise from any seed or profileId.
 */
export function hashSeed(input: string | number): number {
  const str = String(input);
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface HardwarePreset {
  webglVendor: string;
  webglRenderer: string;
  hardwareConcurrency: number[];
  deviceMemory: number[];
  resolutions: Array<[number, number, number]>; // [w, h, dpr]
}

interface OSPreset {
  os: OSPlatform;
  platform: string;
  isMobile?: boolean;
  maxTouchPoints?: number;
  userAgents: string[];
  hardware: HardwarePreset[];
  fonts: string[];
}

const CHROME_VERSIONS = [
  '131.0.0.0',
  '132.0.0.0',
  '133.0.0.0',
  '134.0.0.0',
  '135.0.0.0',
];

const OS_PRESETS: Record<OSPlatform, OSPreset> = {
  Windows: {
    os: 'Windows',
    platform: 'Win32',
    userAgents: CHROME_VERSIONS.map(
      (v) =>
        `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v} Safari/537.36`
    ),
    hardware: [
      {
        webglVendor: 'Google Inc. (NVIDIA)',
        webglRenderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)',
        hardwareConcurrency: [8, 12, 16],
        deviceMemory: [8, 16],
        resolutions: [
          [1920, 1080, 1],
          [2560, 1440, 1],
          [1920, 1080, 1.25],
        ],
      },
      {
        webglVendor: 'Google Inc. (NVIDIA)',
        webglRenderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Direct3D11 vs_5_0 ps_5_0, D3D11)',
        hardwareConcurrency: [8, 12, 16],
        deviceMemory: [16, 32],
        resolutions: [
          [1920, 1080, 1],
          [2560, 1440, 1],
        ],
      },
      {
        webglVendor: 'Google Inc. (NVIDIA)',
        webglRenderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Direct3D11 vs_5_0 ps_5_0, D3D11)',
        hardwareConcurrency: [8, 12, 16],
        deviceMemory: [16],
        resolutions: [
          [1920, 1080, 1],
          [1920, 1080, 1.25],
          [2560, 1440, 1],
        ],
      },
      {
        webglVendor: 'Google Inc. (NVIDIA)',
        webglRenderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11 vs_5_0 ps_5_0, D3D11)',
        hardwareConcurrency: [12, 16, 20],
        deviceMemory: [16, 32],
        resolutions: [
          [2560, 1440, 1],
          [1920, 1080, 1],
          [3840, 2160, 1.5],
        ],
      },
      {
        webglVendor: 'Google Inc. (NVIDIA)',
        webglRenderer: 'ANGLE (NVIDIA, NVIDIA GeForce GTX 1660 SUPER Direct3D11 vs_5_0 ps_5_0, D3D11)',
        hardwareConcurrency: [6, 8, 12],
        deviceMemory: [8, 16],
        resolutions: [
          [1920, 1080, 1],
          [1600, 900, 1],
        ],
      },
      {
        webglVendor: 'Google Inc. (Intel)',
        webglRenderer: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)',
        hardwareConcurrency: [4, 8, 12],
        deviceMemory: [8, 16],
        resolutions: [
          [1920, 1080, 1.25],
          [1366, 768, 1],
          [1536, 864, 1.25],
        ],
      },
      {
        webglVendor: 'Google Inc. (Intel)',
        webglRenderer: 'ANGLE (Intel, Intel(R) UHD Graphics 770 Direct3D11 vs_5_0 ps_5_0, D3D11)',
        hardwareConcurrency: [8, 12, 16],
        deviceMemory: [8, 16],
        resolutions: [
          [1920, 1080, 1],
          [2560, 1440, 1.25],
        ],
      },
      {
        webglVendor: 'Google Inc. (AMD)',
        webglRenderer: 'ANGLE (AMD, AMD Radeon RX 6700 XT Direct3D11 vs_5_0 ps_5_0, D3D11)',
        hardwareConcurrency: [8, 12, 16],
        deviceMemory: [16],
        resolutions: [
          [1920, 1080, 1],
          [2560, 1440, 1],
        ],
      },
      {
        webglVendor: 'Google Inc. (AMD)',
        webglRenderer: 'ANGLE (AMD, AMD Radeon RX 7600 Direct3D11 vs_5_0 ps_5_0, D3D11)',
        hardwareConcurrency: [8, 12, 16],
        deviceMemory: [16, 32],
        resolutions: [
          [1920, 1080, 1],
          [2560, 1440, 1],
        ],
      },
    ],
    fonts: [
      'Arial',
      'Calibri',
      'Cambria',
      'Candara',
      'Consolas',
      'Constantia',
      'Corbel',
      'Courier New',
      'Georgia',
      'Impact',
      'Lucida Console',
      'Microsoft Sans Serif',
      'Segoe UI',
      'Tahoma',
      'Times New Roman',
      'Trebuchet MS',
      'Verdana',
    ],
  },
  macOS: {
    os: 'macOS',
    platform: 'MacIntel',
    userAgents: CHROME_VERSIONS.flatMap((v) => [
      `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v} Safari/537.36`,
    ]),
    hardware: [
      {
        webglVendor: 'Google Inc. (Apple)',
        webglRenderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)',
        hardwareConcurrency: [8],
        deviceMemory: [8, 16],
        resolutions: [
          [1440, 900, 2],
          [1680, 1050, 2],
          [1920, 1080, 2],
        ],
      },
      {
        webglVendor: 'Google Inc. (Apple)',
        webglRenderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro, Unspecified Version)',
        hardwareConcurrency: [10, 12],
        deviceMemory: [16, 32],
        resolutions: [
          [1512, 982, 2],
          [1728, 1117, 2],
          [2560, 1440, 2],
        ],
      },
      {
        webglVendor: 'Google Inc. (Apple)',
        webglRenderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M3, Unspecified Version)',
        hardwareConcurrency: [8, 10],
        deviceMemory: [8, 16, 24],
        resolutions: [
          [1470, 956, 2],
          [1512, 982, 2],
          [1680, 1050, 2],
        ],
      },
      {
        webglVendor: 'Google Inc. (Apple)',
        webglRenderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Pro, Unspecified Version)',
        hardwareConcurrency: [12, 14],
        deviceMemory: [24, 32],
        resolutions: [
          [1512, 982, 2],
          [1728, 1117, 2],
        ],
      },
    ],
    fonts: [
      'American Typewriter',
      'Arial',
      'Avenir',
      'Avenir Next',
      'Courier New',
      'Futura',
      'Geneva',
      'Georgia',
      'Gill Sans',
      'Helvetica',
      'Helvetica Neue',
      'Lucida Grande',
      'Menlo',
      'Monaco',
      'Optima',
      'Palatino',
      'SF Pro Display',
      'SF Pro Text',
      'Times New Roman',
      'Verdana',
    ],
  },
  Linux: {
    os: 'Linux',
    platform: 'Linux x86_64',
    userAgents: CHROME_VERSIONS.map(
      (v) =>
        `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v} Safari/537.36`
    ),
    hardware: [
      {
        webglVendor: 'Google Inc. (Intel)',
        webglRenderer: 'ANGLE (Intel, Mesa Intel(R) UHD Graphics 630 (CFL GT2), OpenGL 4.6)',
        hardwareConcurrency: [4, 8],
        deviceMemory: [8, 16],
        resolutions: [
          [1920, 1080, 1],
          [1600, 900, 1],
        ],
      },
      {
        webglVendor: 'Google Inc. (AMD)',
        webglRenderer: 'ANGLE (AMD, AMD Radeon RX 6600 (radeonsi, navi23, LLVM 17.0.6), OpenGL 4.6)',
        hardwareConcurrency: [8, 12, 16],
        deviceMemory: [16, 32],
        resolutions: [
          [1920, 1080, 1],
          [2560, 1440, 1],
        ],
      },
      {
        webglVendor: 'Google Inc. (NVIDIA Corporation)',
        webglRenderer: 'ANGLE (NVIDIA Corporation, NVIDIA GeForce GTX 1660 Ti/PCIe/SSE2, OpenGL 4.6.0)',
        hardwareConcurrency: [6, 8, 12],
        deviceMemory: [8, 16],
        resolutions: [
          [1920, 1080, 1],
          [2560, 1440, 1],
        ],
      },
    ],
    fonts: [
      'Cantarell',
      'DejaVu Sans',
      'DejaVu Sans Mono',
      'DejaVu Serif',
      'Droid Sans',
      'FreeMono',
      'FreeSans',
      'FreeSerif',
      'Liberation Mono',
      'Liberation Sans',
      'Liberation Serif',
      'Noto Sans',
      'Ubuntu',
      'Ubuntu Mono',
    ],
  },
  Android: {
    os: 'Android',
    platform: 'Linux armv8l',
    isMobile: true,
    maxTouchPoints: 5,
    userAgents: CHROME_VERSIONS.flatMap((v) => [
      `Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v} Mobile Safari/537.36`,
      `Mozilla/5.0 (Linux; Android 15; Pixel 9 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v} Mobile Safari/537.36`,
      `Mozilla/5.0 (Linux; Android 14; CPH2581) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v} Mobile Safari/537.36`,
    ]),
    hardware: [
      {
        webglVendor: 'Qualcomm',
        webglRenderer: 'Adreno (TM) 750',
        hardwareConcurrency: [8],
        deviceMemory: [8, 12],
        resolutions: [
          [412, 915, 3],
          [384, 854, 3],
        ],
      },
      {
        webglVendor: 'ARM',
        webglRenderer: 'Mali-G715-Immortalis MC11',
        hardwareConcurrency: [8],
        deviceMemory: [8, 12],
        resolutions: [
          [412, 915, 2.625],
          [412, 892, 3],
        ],
      },
      {
        webglVendor: 'Qualcomm',
        webglRenderer: 'Adreno (TM) 740',
        hardwareConcurrency: [8],
        deviceMemory: [8],
        resolutions: [
          [393, 873, 2.75],
          [412, 915, 3],
        ],
      },
    ],
    fonts: [
      'Droid Sans',
      'Droid Serif',
      'Noto Color Emoji',
      'Noto Sans',
      'Noto Serif',
      'Roboto',
      'Roboto Condensed',
      'Roboto Mono',
    ],
  },
  iOS: {
    os: 'iOS',
    platform: 'iPhone',
    isMobile: true,
    maxTouchPoints: 5,
    userAgents: [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/134.0.6998.99 Mobile/15E148 Safari/604.1',
    ],
    hardware: [
      {
        webglVendor: 'Apple Inc.',
        webglRenderer: 'Apple GPU',
        hardwareConcurrency: [6],
        deviceMemory: [4, 8],
        resolutions: [
          [393, 852, 3],
          [430, 932, 3],
          [390, 844, 3],
        ],
      },
    ],
    fonts: [
      'Arial',
      'Avenir',
      'Avenir Next',
      'Courier New',
      'Georgia',
      'Helvetica',
      'Helvetica Neue',
      'SF Pro Display',
      'SF Pro Text',
      'Times New Roman',
    ],
  },
};

export const LOCALE_PRESETS: Array<{ timezone: string; locale: string; languages: string[]; lat: number; lon: number }> = [
  { timezone: 'America/New_York', locale: 'en-US', languages: ['en-US', 'en'], lat: 40.7128, lon: -74.006 },
  { timezone: 'America/Los_Angeles', locale: 'en-US', languages: ['en-US', 'en'], lat: 34.0522, lon: -118.2437 },
  { timezone: 'America/Chicago', locale: 'en-US', languages: ['en-US', 'en'], lat: 41.8781, lon: -87.6298 },
  { timezone: 'Europe/London', locale: 'en-GB', languages: ['en-GB', 'en'], lat: 51.5072, lon: -0.1276 },
  { timezone: 'Europe/Berlin', locale: 'de-DE', languages: ['de-DE', 'de', 'en-US', 'en'], lat: 52.52, lon: 13.405 },
  { timezone: 'Europe/Paris', locale: 'fr-FR', languages: ['fr-FR', 'fr', 'en-US', 'en'], lat: 48.8566, lon: 2.3522 },
  { timezone: 'Europe/Amsterdam', locale: 'nl-NL', languages: ['nl-NL', 'nl', 'en-US', 'en'], lat: 52.3676, lon: 4.9041 },
  { timezone: 'Asia/Tokyo', locale: 'ja-JP', languages: ['ja-JP', 'ja', 'en-US', 'en'], lat: 35.6762, lon: 139.6503 },
  { timezone: 'Asia/Singapore', locale: 'en-SG', languages: ['en-SG', 'en'], lat: 1.3521, lon: 103.8198 },
  { timezone: 'Australia/Sydney', locale: 'en-AU', languages: ['en-AU', 'en'], lat: -33.8688, lon: 151.2093 },
];

export const COMMON_TIMEZONES: string[] = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Toronto',
  'America/Sao_Paulo',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Paris',
  'Europe/Amsterdam',
  'Europe/Madrid',
  'Europe/Warsaw',
  'Europe/Istanbul',
  'Asia/Dubai',
  'Asia/Almaty',
  'Asia/Singapore',
  'Asia/Hong_Kong',
  'Asia/Tokyo',
  'Asia/Seoul',
  'Australia/Sydney',
  'UTC',
];

export const COMMON_RESOLUTIONS: Array<[number, number]> = [
  [1366, 768],
  [1440, 900],
  [1512, 982],
  [1536, 864],
  [1680, 1050],
  [1728, 1117],
  [1920, 1080],
  [2560, 1440],
  [3840, 2160],
];

function pick<T>(rng: () => number, items: T[]): T {
  return items[Math.floor(rng() * items.length)];
}

/**
 * Generates a coherent hardware + OS + GPU + font + locale fingerprint.
 * Deterministic when a numeric seed is provided; uses crypto/time-mixed seed otherwise.
 */
export function generateCoherentFingerprint(
  requestedOs?: OSPlatform,
  providedSeed?: number
): FingerprintConfig {
  const baseSeed =
    providedSeed !== undefined
      ? providedSeed >>> 0
      : hashSeed(`${Date.now()}-${Math.random()}-${Math.random()}`);
  const rng = mulberry32(baseSeed);

  const osList: OSPlatform[] = ['Windows', 'macOS', 'Linux'];
  const os: OSPlatform = requestedOs ?? pick(rng, osList);
  const preset = OS_PRESETS[os];
  const hw = pick(rng, preset.hardware);
  const [screenWidth, screenHeight, devicePixelRatio] = pick(rng, hw.resolutions);
  const localePreset = pick(rng, LOCALE_PRESETS);

  // Choose a deterministic realistic subset of fonts from the OS font set (keeping core fonts)
  const shuffledOptional = preset.fonts.slice(5).sort(() => rng() - 0.5);
  const fontCount = Math.max(8, Math.floor(preset.fonts.length * (0.7 + rng() * 0.3)));
  const fonts = Array.from(new Set([...preset.fonts.slice(0, 5), ...shuffledOptional.slice(0, fontCount - 5)])).sort();

  const canvasSeed = Math.floor(rng() * 0x7fffffff) + 1;
  const webglSeed = Math.floor(rng() * 0x7fffffff) + 1;
  const audioSeed = Math.floor(rng() * 0x7fffffff) + 1;

  return {
    os,
    platform: preset.platform,
    userAgent: pick(rng, preset.userAgents),
    screenWidth,
    screenHeight,
    devicePixelRatio,
    isMobile: Boolean(preset.isMobile),
    maxTouchPoints: preset.maxTouchPoints ?? 0,
    timezone: localePreset.timezone,
    locale: localePreset.locale,
    languages: [...localePreset.languages],
    webrtcMode: 'Altered',
    webrtcPublicIp: null,
    canvasSeed,
    webglSeed,
    audioSeed,
    webglVendor: hw.webglVendor,
    webglRenderer: hw.webglRenderer,
    hardwareConcurrency: pick(rng, hw.hardwareConcurrency),
    deviceMemory: pick(rng, hw.deviceMemory),
    fonts,
    geolocationLat: localePreset.lat,
    geolocationLon: localePreset.lon,
    doNotTrack: rng() > 0.7 ? '1' : null,
  };
}

export function getPresetHardwareForOs(os: OSPlatform): Array<{ vendor: string; renderer: string }> {
  return OS_PRESETS[os].hardware.map((h) => ({
    vendor: h.webglVendor,
    renderer: h.webglRenderer,
  }));
}

export function getDefaultFontsForOs(os: OSPlatform): string[] {
  return [...OS_PRESETS[os].fonts];
}
