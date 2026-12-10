import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

export interface SyncedChromiumCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires: number;
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'Strict' | 'Lax' | 'None';
}

interface ChromeCookieRow {
  host_key: string;
  name: string;
  value: string;
  encrypted_value: Buffer | null;
  path: string;
  expires_utc: number;
  is_secure: number;
  is_httponly: number;
  samesite: number;
}

/**
 * Unwraps Chromium's Windows DPAPI-protected `os_crypt.encrypted_key` from `<userDataDir>/Local State`.
 */
function loadWindowsAesMasterKey(userDataDir: string): Buffer | null {
  if (os.platform() !== 'win32') return null;
  const localStatePath = path.join(userDataDir, 'Local State');
  if (!fs.existsSync(localStatePath)) return null;

  try {
    const parsed = JSON.parse(fs.readFileSync(localStatePath, 'utf8')) as {
      os_crypt?: { encrypted_key?: string };
    };
    const b64 = parsed.os_crypt?.encrypted_key;
    if (!b64) return null;
    const raw = Buffer.from(b64, 'base64');
    // Strip leading ASCII "DPAPI" (5 bytes)
    if (raw.length <= 5 || raw.subarray(0, 5).toString('ascii') !== 'DPAPI') return null;
    const dpapiBlobB64 = raw.subarray(5).toString('base64');

    const psScript = [
      'Add-Type -AssemblyName System.Security',
      `$b = [Convert]::FromBase64String('${dpapiBlobB64}')`,
      '$u = [System.Security.Cryptography.ProtectedData]::Unprotect($b, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)',
      '[Convert]::ToBase64String($u)',
    ].join('; ');

    const out = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', psScript],
      { encoding: 'utf8', timeout: 5000, windowsHide: true }
    ).trim();
    if (!out) return null;
    const key = Buffer.from(out, 'base64');
    return key.length === 32 ? key : null;
  } catch {
    return null;
  }
}

function decryptChromeCookieValue(encrypted: Buffer | null, aesKey: Buffer | null): string | null {
  if (!encrypted || encrypted.length === 0) return null;
  const prefix = encrypted.subarray(0, 3).toString('ascii');
  if ((prefix === 'v10' || prefix === 'v11') && aesKey && encrypted.length > 3 + 12 + 16) {
    try {
      const iv = encrypted.subarray(3, 15);
      const tag = encrypted.subarray(encrypted.length - 16);
      const data = encrypted.subarray(15, encrypted.length - 16);
      const decipher = crypto.createDecipheriv('aes-256-gcm', aesKey, iv);
      decipher.setAuthTag(tag);
      const plain = Buffer.concat([decipher.update(data), decipher.final()]);
      // Chromium >= v130 prefixes 32-byte SHA-256 domain hash before cookie value in v10 blobs when DB version >= 24;
      // detect cleanly by skipping non-printable leading 32 bytes if present
      if (plain.length > 32) {
        const hasBinaryPrefix = plain.subarray(0, 32).some((b) => b < 0x20 || b > 0x7e);
        if (hasBinaryPrefix) {
          const tail = plain.subarray(32).toString('utf8');
          if (tail && !/[\x00-\x08]/.test(tail)) return tail;
        }
      }
      return plain.toString('utf8');
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Reads Chromium's on-disk SQLite Cookies DB (`Default/Network/Cookies` or `Default/Cookies`)
 * after a Zero-CDP browser closes, decrypting plaintext and Windows v10/v11 AES-GCM cookies
 * so GhostProfile's encrypted SQLite vault & Cookie Modal stay populated even without CDP.
 */
export function extractZeroCdpChromiumCookies(userDataDir: string): SyncedChromiumCookie[] {
  const candidates = [
    path.join(userDataDir, 'Default', 'Network', 'Cookies'),
    path.join(userDataDir, 'Default', 'Cookies'),
  ];
  const cookieDbPath = candidates.find((p) => fs.existsSync(p));
  if (!cookieDbPath) return [];

  const tmpCopy = path.join(os.tmpdir(), `gp-cookies-${Date.now()}-${Math.random().toString(16).slice(2)}.db`);
  let db: Database.Database | null = null;
  try {
    fs.copyFileSync(cookieDbPath, tmpCopy);
    // Copy WAL/SHM if present so uncommitted writes are visible
    for (const ext of ['-wal', '-shm']) {
      if (fs.existsSync(cookieDbPath + ext)) {
        fs.copyFileSync(cookieDbPath + ext, tmpCopy + ext);
      }
    }

    const aesKey = loadWindowsAesMasterKey(userDataDir);
    db = new Database(tmpCopy, { readonly: true, fileMustExist: true });
    const rows = db
      .prepare(
        `SELECT host_key, name, value, encrypted_value, path, expires_utc, is_secure, is_httponly, samesite
         FROM cookies`
      )
      .all() as ChromeCookieRow[];

    const out: SyncedChromiumCookie[] = [];
    for (const row of rows) {
      let val = row.value || '';
      if (!val && row.encrypted_value && row.encrypted_value.length > 0) {
        val = decryptChromeCookieValue(row.encrypted_value, aesKey) ?? '';
      }
      if (!val) continue;

      // Convert WebKit epoch (microseconds since 1601-01-01) to Unix seconds
      const unixExpires =
        row.expires_utc && row.expires_utc > 0
          ? Math.max(0, Math.floor(row.expires_utc / 1_000_000 - 11644473600))
          : -1;

      const sameSite: 'Strict' | 'Lax' | 'None' =
        row.samesite === 2 ? 'Strict' : row.samesite === 0 ? 'None' : 'Lax';

      out.push({
        name: row.name,
        value: val,
        domain: row.host_key,
        path: row.path || '/',
        expires: unixExpires,
        httpOnly: row.is_httponly === 1,
        secure: row.is_secure === 1,
        sameSite,
      });
    }
    return out;
  } catch {
    return [];
  } finally {
    try {
      db?.close();
    } catch {}
    for (const ext of ['', '-wal', '-shm']) {
      fs.rmSync(tmpCopy + ext, { force: true });
    }
  }
}
