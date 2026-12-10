import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type { AccountVault, BookmarkEntry, FingerprintConfig, ProfileRecord } from '@shared/types';
import {
  createProfile,
  getProfileById,
  loadEncryptedCookies,
  saveEncryptedCookies,
} from '../db/profiles-repo';
import { getSettings } from '../db/settings-repo';

const BUNDLE_MAGIC = Buffer.from('GPZIP1\0\0', 'ascii'); // 8 bytes
const DEFAULT_PASSPHRASE = 'ghostprofile-portable-bundle-v1';
const MAX_STORAGE_BYTES = 32 * 1024 * 1024; // 32 MB cap for LocalStorage / IndexedDB transfer

interface StorageFileBlob {
  relPath: string; // relative to Default/
  dataBase64: string;
}

interface ProfileBundlePayload {
  version: 1;
  exportedAt: string;
  profile: {
    name: string;
    tags: string[];
    notes: string;
    autoMatchProxyGeo: boolean;
    fingerprint: FingerprintConfig;
    startupUrl: string;
    bookmarks: BookmarkEntry[];
    accountVault: AccountVault | null;
  };
  cookies: unknown[];
  storageFiles: StorageFileBlob[];
}

function collectStorageFiles(defaultDir: string): StorageFileBlob[] {
  const results: StorageFileBlob[] = [];
  let totalBytes = 0;

  const targetSubdirs = ['Local Storage', 'IndexedDB'];
  const walk = (absDir: string) => {
    if (!fs.existsSync(absDir)) return;
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      if (entry.name === 'LOCK' || entry.name.endsWith('.log')) continue;
      const full = path.join(absDir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        const stat = fs.statSync(full);
        if (totalBytes + stat.size > MAX_STORAGE_BYTES) continue;
        totalBytes += stat.size;
        const relPath = path.relative(defaultDir, full).replace(/\\/g, '/');
        results.push({
          relPath,
          dataBase64: fs.readFileSync(full).toString('base64'),
        });
      }
    }
  };

  for (const sub of targetSubdirs) {
    walk(path.join(defaultDir, sub));
  }
  return results;
}

/**
 * Exports a complete GhostProfile (fingerprint, encrypted cookies, account vault, bookmarks,
 * plus LocalStorage & IndexedDB state) into an AES-256-GCM encrypted `.gpzip` bundle.
 */
export function exportProfileToBundle(
  profileId: string,
  outputFilePath: string,
  passphrase?: string
): { filePath: string; bytes: number; cookieCount: number; storageFiles: number } {
  const profile = getProfileById(profileId);
  if (!profile) throw new Error(`Profile not found: ${profileId}`);

  const settings = getSettings();
  const defaultDir = path.join(settings.profilesDataDir, profile.id, 'Default');

  const loadedCookies = loadEncryptedCookies(profile.id);
  const cookies: unknown[] = Array.isArray(loadedCookies) ? loadedCookies : [];

  const storageFiles = collectStorageFiles(defaultDir);
  const payload: ProfileBundlePayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    profile: {
      name: profile.name,
      tags: profile.tags,
      notes: profile.notes,
      autoMatchProxyGeo: profile.autoMatchProxyGeo,
      fingerprint: profile.fingerprint,
      startupUrl: profile.startupUrl,
      bookmarks: profile.bookmarks,
      accountVault: profile.accountVault,
    },
    cookies,
    storageFiles,
  };

  const compressed = zlib.gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'));
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(passphrase?.trim() || DEFAULT_PASSPHRASE, salt, 32);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const outBuf = Buffer.concat([BUNDLE_MAGIC, salt, iv, authTag, encrypted]);
  fs.mkdirSync(path.dirname(outputFilePath), { recursive: true });
  fs.writeFileSync(outputFilePath, outBuf);

  return {
    filePath: outputFilePath,
    bytes: outBuf.length,
    cookieCount: cookies.length,
    storageFiles: storageFiles.length,
  };
}

/**
 * Imports an AES-256-GCM encrypted `.gpzip` bundle into a new GhostProfile,
 * restoring fingerprint, bookmarks, account vault, cookies, LocalStorage & IndexedDB.
 */
export function importProfileFromBundle(
  bundleFilePath: string,
  passphrase?: string
): ProfileRecord {
  if (!fs.existsSync(bundleFilePath)) {
    throw new Error(`Bundle file not found: ${bundleFilePath}`);
  }
  const buf = fs.readFileSync(bundleFilePath);
  if (buf.length < 8 + 16 + 12 + 16 || !buf.subarray(0, 8).equals(BUNDLE_MAGIC)) {
    throw new Error('Invalid .gpzip bundle header');
  }

  const salt = buf.subarray(8, 24);
  const iv = buf.subarray(24, 36);
  const authTag = buf.subarray(36, 52);
  const ciphertext = buf.subarray(52);

  let compressed: Buffer;
  try {
    const key = crypto.scryptSync(passphrase?.trim() || DEFAULT_PASSPHRASE, salt, 32);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    compressed = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new Error('Failed to decrypt .gpzip bundle — wrong passphrase or corrupted file');
  }

  const payload = JSON.parse(zlib.gunzipSync(compressed).toString('utf8')) as ProfileBundlePayload;
  if (!payload?.profile?.fingerprint) {
    throw new Error('Malformed .gpzip profile payload');
  }

  const created = createProfile({
    name: `${payload.profile.name} (Imported)`,
    tags: payload.profile.tags || [],
    notes: payload.profile.notes || '',
    autoMatchProxyGeo: payload.profile.autoMatchProxyGeo,
    fingerprint: payload.profile.fingerprint,
    startupUrl: payload.profile.startupUrl,
    bookmarks: payload.profile.bookmarks || [],
    accountVault: payload.profile.accountVault ?? null,
  });

  if (Array.isArray(payload.cookies) && payload.cookies.length > 0) {
    saveEncryptedCookies(created.id, payload.cookies);
  }

  if (Array.isArray(payload.storageFiles) && payload.storageFiles.length > 0) {
    const settings = getSettings();
    const defaultDir = path.join(settings.profilesDataDir, created.id, 'Default');
    const resolvedRoot = path.resolve(defaultDir);
    for (const file of payload.storageFiles) {
      const target = path.resolve(defaultDir, file.relPath);
      if (!target.startsWith(resolvedRoot + path.sep)) continue; // path traversal guard
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, Buffer.from(file.dataBase64, 'base64'));
    }
  }

  return getProfileById(created.id)!;
}
