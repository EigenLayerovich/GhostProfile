import path from 'node:path';
import type { AppSettings } from '@shared/types';
import { getDataDir, getDb } from './database';
import { detectChromiumBinary } from '../browser/chromium-finder';

const SETTING_KEYS = [
  'chromiumBinaryPath',
  'profilesDataDir',
  'localApiPort',
  'localApiEnabled',
  'defaultStartupUrl',
  'encryptSessionBackups',
  'stealthNoCdpMode',
  'verifyProxyBeforeLaunch',
  'updateFeedUrl',
  'batchLaunchDelayMs',
  'ramWarningThresholdPercent',
  'proxyHealthCheckIntervalMin',
] as const;

export function getSettings(): AppSettings {
  const db = getDb();
  const rows = db.prepare('SELECT key, value FROM settings').all() as Array<{
    key: string;
    value: string;
  }>;
  const map = new Map(rows.map((r) => [r.key, r.value]));

  return {
    chromiumBinaryPath: map.get('chromiumBinaryPath') ?? '',
    detectedChromiumPath: detectChromiumBinary(),
    profilesDataDir: map.get('profilesDataDir') ?? path.join(getDataDir(), 'profiles'),
    localApiPort: Number(process.env.GHOSTPROFILE_API_PORT ?? map.get('localApiPort') ?? '50325'),
    localApiEnabled: (map.get('localApiEnabled') ?? 'true') === 'true',
    defaultStartupUrl:
      map.get('defaultStartupUrl') ?? 'https://browserleaks.com/javascript',
    encryptSessionBackups: (map.get('encryptSessionBackups') ?? 'true') === 'true',
    stealthNoCdpMode: (map.get('stealthNoCdpMode') ?? 'true') === 'true',
    verifyProxyBeforeLaunch: (map.get('verifyProxyBeforeLaunch') ?? 'true') === 'true',
    updateFeedUrl: map.get('updateFeedUrl') ?? '',
    batchLaunchDelayMs: Math.max(0, Number(map.get('batchLaunchDelayMs') ?? '1500') || 0),
    ramWarningThresholdPercent: Math.min(
      98,
      Math.max(50, Number(map.get('ramWarningThresholdPercent') ?? '85') || 85)
    ),
    proxyHealthCheckIntervalMin: Math.max(
      0,
      Number(map.get('proxyHealthCheckIntervalMin') ?? '0') || 0
    ),
  };
}

export function updateSettings(partial: Partial<AppSettings>): AppSettings {
  const db = getDb();
  const upsert = db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );

  for (const key of SETTING_KEYS) {
    if (partial[key] !== undefined) {
      upsert.run(key, String(partial[key]));
    }
  }

  return getSettings();
}
