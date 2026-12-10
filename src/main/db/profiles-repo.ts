import crypto from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import type {
  AccountVault,
  BookmarkEntry,
  BulkEditInput,
  FingerprintConfig,
  MassCreateInput,
  OSPlatform,
  ProfileInput,
  ProfileRecord,
  ProxyRecord,
} from '@shared/types';
import { generateCoherentFingerprint, hashSeed } from '@shared/fingerprint-presets';
import {
  decryptPayload,
  decryptSecretField,
  encryptPayload,
  encryptSecretField,
  getDb,
} from './database';
import { listProxies } from './proxies-repo';

interface ProfileRow {
  id: string;
  name: string;
  group_id: string | null;
  group_name?: string | null;
  group_color?: string | null;
  tags_json: string;
  notes: string;
  proxy_id: string | null;
  auto_match_proxy_geo: number;
  fingerprint_json: string;
  startup_url: string;
  bookmarks_json?: string;
  account_vault_enc?: string | null;
  encrypted_cookies: string | null;
  deleted_at: string | null;
  last_opened_at: string | null;
  created_at: string;
  updated_at: string;
}

function decodeVault(enc: string | null | undefined): AccountVault | null {
  if (!enc) return null;
  try {
    const plain = decryptSecretField(enc);
    if (!plain) return null;
    return JSON.parse(plain) as AccountVault;
  } catch {
    return null;
  }
}

function encodeVault(vault: AccountVault | null | undefined): string | null {
  if (!vault) return null;
  const hasAny = Boolean(
    vault.platform?.trim() ||
      vault.username?.trim() ||
      vault.email?.trim() ||
      vault.password?.trim() ||
      vault.recoveryEmail?.trim() ||
      vault.totpSecret?.trim() ||
      vault.notes?.trim()
  );
  if (!hasAny) return null;
  return encryptSecretField(JSON.stringify(vault));
}

function mapProfile(row: ProfileRow): ProfileRecord {
  return {
    id: row.id,
    name: row.name,
    groupId: row.group_id,
    groupName: row.group_name ?? null,
    groupColor: row.group_color ?? null,
    tags: JSON.parse(row.tags_json || '[]') as string[],
    notes: row.notes || '',
    proxyId: row.proxy_id,
    autoMatchProxyGeo: row.auto_match_proxy_geo === 1,
    fingerprint: JSON.parse(row.fingerprint_json) as FingerprintConfig,
    startupUrl: row.startup_url || 'https://browserleaks.com/javascript',
    bookmarks: JSON.parse(row.bookmarks_json || '[]') as BookmarkEntry[],
    accountVault: decodeVault(row.account_vault_enc),
    hasEncryptedSession: Boolean(row.encrypted_cookies),
    deletedAt: row.deleted_at ?? null,
    lastOpenedAt: row.last_opened_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listProfiles(): ProfileRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT p.*, g.name AS group_name, g.color AS group_color
       FROM profiles p
       LEFT JOIN groups g ON g.id = p.group_id
       WHERE p.deleted_at IS NULL
       ORDER BY p.created_at DESC`
    )
    .all() as ProfileRow[];
  return rows.map(mapProfile);
}

export function listTrashedProfiles(): ProfileRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT p.*, g.name AS group_name, g.color AS group_color
       FROM profiles p
       LEFT JOIN groups g ON g.id = p.group_id
       WHERE p.deleted_at IS NOT NULL
       ORDER BY p.deleted_at DESC`
    )
    .all() as ProfileRow[];
  return rows.map(mapProfile);
}

export function getProfileById(id: string): ProfileRecord | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT p.*, g.name AS group_name, g.color AS group_color
       FROM profiles p
       LEFT JOIN groups g ON g.id = p.group_id
       WHERE p.id = ?`
    )
    .get(id) as ProfileRow | undefined;
  return row ? mapProfile(row) : null;
}

export function createProfile(input: ProfileInput): ProfileRecord {
  const db = getDb();
  const id = `gp-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  const name = input.name.trim() || `Profile ${id.slice(-4)}`;
  const fp = input.fingerprint ?? generateCoherentFingerprint(undefined, hashSeed(id));

  db.prepare(
    `INSERT INTO profiles (
      id, name, group_id, tags_json, notes, proxy_id, auto_match_proxy_geo,
      fingerprint_json, startup_url, bookmarks_json, account_vault_enc, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    name,
    input.groupId ?? null,
    JSON.stringify(input.tags ?? []),
    input.notes ?? '',
    input.proxyId ?? null,
    input.autoMatchProxyGeo === false ? 0 : 1,
    JSON.stringify(fp),
    input.startupUrl || 'https://browserleaks.com/javascript',
    JSON.stringify(input.bookmarks ?? []),
    encodeVault(input.accountVault),
    now,
    now
  );

  return getProfileById(id)!;
}

export function updateProfile(id: string, input: Partial<ProfileInput>): ProfileRecord {
  const existing = getProfileById(id);
  if (!existing) throw new Error(`Profile not found: ${id}`);

  const db = getDb();
  const now = new Date().toISOString();
  const name = input.name !== undefined ? input.name.trim() : existing.name;
  const groupId = input.groupId !== undefined ? input.groupId : existing.groupId;
  const tags = input.tags !== undefined ? input.tags : existing.tags;
  const notes = input.notes !== undefined ? input.notes : existing.notes;
  const proxyId = input.proxyId !== undefined ? input.proxyId : existing.proxyId;
  const autoMatch =
    input.autoMatchProxyGeo !== undefined ? input.autoMatchProxyGeo : existing.autoMatchProxyGeo;
  const fingerprint = input.fingerprint ?? existing.fingerprint;
  const startupUrl = input.startupUrl ?? existing.startupUrl;
  const bookmarks = input.bookmarks !== undefined ? input.bookmarks : existing.bookmarks;
  const vault = input.accountVault !== undefined ? input.accountVault : existing.accountVault;

  db.prepare(
    `UPDATE profiles SET
      name = ?, group_id = ?, tags_json = ?, notes = ?, proxy_id = ?,
      auto_match_proxy_geo = ?, fingerprint_json = ?, startup_url = ?,
      bookmarks_json = ?, account_vault_enc = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    name,
    groupId,
    JSON.stringify(tags),
    notes,
    proxyId,
    autoMatch ? 1 : 0,
    JSON.stringify(fingerprint),
    startupUrl,
    JSON.stringify(bookmarks),
    encodeVault(vault),
    now,
    id
  );

  return getProfileById(id)!;
}

export function saveAccountVault(profileId: string, vault: AccountVault | null): ProfileRecord {
  return updateProfile(profileId, { accountVault: vault });
}

export function cloneProfile(id: string): ProfileRecord {
  const existing = getProfileById(id);
  if (!existing) throw new Error(`Profile not found: ${id}`);

  // Fresh deterministic noise seeds on clone so the cloned profile has a distinct identity
  const newSeed = hashSeed(`${existing.id}-clone-${Date.now()}-${Math.random()}`);
  const clonedFp: FingerprintConfig = {
    ...existing.fingerprint,
    canvasSeed: (newSeed ^ 0x13579bdf) >>> 0 || 101,
    webglSeed: (newSeed ^ 0x2468ace0) >>> 0 || 202,
    audioSeed: (newSeed ^ 0x55aa55aa) >>> 0 || 303,
  };

  return createProfile({
    name: `${existing.name} (Copy)`,
    groupId: existing.groupId,
    tags: [...existing.tags],
    notes: existing.notes,
    proxyId: existing.proxyId,
    autoMatchProxyGeo: existing.autoMatchProxyGeo,
    fingerprint: clonedFp,
    startupUrl: existing.startupUrl,
  });
}

/** Soft-deletes a profile into Trash (recoverable for 7 days). */
export function deleteProfile(id: string): boolean {
  const db = getDb();
  const now = new Date().toISOString();
  const res = db
    .prepare('UPDATE profiles SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL')
    .run(now, now, id);
  return res.changes > 0;
}

export function restoreProfile(id: string): boolean {
  const db = getDb();
  const res = db
    .prepare('UPDATE profiles SET deleted_at = NULL, updated_at = ? WHERE id = ? AND deleted_at IS NOT NULL')
    .run(new Date().toISOString(), id);
  return res.changes > 0;
}

export function permanentlyDeleteProfile(id: string): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM profiles WHERE id = ?').run(id);
  return res.changes > 0;
}

export function emptyTrash(): string[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT id FROM profiles WHERE deleted_at IS NOT NULL')
    .all() as Array<{ id: string }>;
  db.prepare('DELETE FROM profiles WHERE deleted_at IS NOT NULL').run();
  return rows.map((r) => r.id);
}

export function bulkEditProfiles(input: BulkEditInput): { updated: number } {
  const db = getDb();
  const ids = input.profileIds.filter(Boolean);
  if (ids.length === 0) return { updated: 0 };

  const allProxies = listProxies();
  let proxyPool: ProxyRecord[] = [];
  if (input.proxyStrategy === 'round_robin') {
    proxyPool = allProxies;
  } else if (input.proxyStrategy === 'round_robin_online') {
    proxyPool = allProxies.filter((p) => p.status === 'online');
  } else if (input.proxyStrategy === 'unique_unused') {
    const usedRows = db
      .prepare('SELECT DISTINCT proxy_id FROM profiles WHERE proxy_id IS NOT NULL AND deleted_at IS NULL')
      .all() as Array<{ proxy_id: string }>;
    const usedSet = new Set(usedRows.map((r) => r.proxy_id));
    proxyPool = allProxies.filter((p) => !usedSet.has(p.id));
  }

  let updated = 0;
  const tx = db.transaction(() => {
    for (let i = 0; i < ids.length; i++) {
      const existing = getProfileById(ids[i]);
      if (!existing || existing.deletedAt) continue;

      const patch: Partial<ProfileInput> = {};
      if (input.groupId !== undefined && input.groupId !== '__unchanged__') {
        patch.groupId = input.groupId;
      }
      if (input.tagsMode === 'replace' && Array.isArray(input.tags)) {
        patch.tags = input.tags;
      } else if (input.tagsMode === 'add' && Array.isArray(input.tags)) {
        patch.tags = Array.from(new Set([...existing.tags, ...input.tags]));
      }
      if (input.startupUrl && input.startupUrl.trim()) {
        patch.startupUrl = input.startupUrl.trim();
      }

      let nextFp = { ...existing.fingerprint };
      if (input.randomizeFingerprints) {
        const seed = (crypto.randomBytes(4).readUInt32BE(0) & 0x7fffffff) || 1;
        nextFp = generateCoherentFingerprint(existing.fingerprint.os, seed);
        nextFp.webrtcMode = existing.fingerprint.webrtcMode;
        patch.fingerprint = nextFp;
      }

      if (input.proxyStrategy && input.proxyStrategy !== 'unchanged') {
        let assignedProxy: ProxyRecord | null = null;
        if (input.proxyStrategy === 'none') {
          patch.proxyId = null;
        } else if (input.proxyStrategy === 'specific') {
          assignedProxy = allProxies.find((p) => p.id === input.specificProxyId) ?? null;
          patch.proxyId = assignedProxy?.id ?? null;
        } else if (proxyPool.length > 0) {
          assignedProxy =
            input.proxyStrategy === 'unique_unused'
              ? i < proxyPool.length
                ? proxyPool[i]
                : null
              : proxyPool[i % proxyPool.length];
          patch.proxyId = assignedProxy?.id ?? null;
        }

        if (assignedProxy && existing.autoMatchProxyGeo) {
          if (assignedProxy.timezone) nextFp.timezone = assignedProxy.timezone;
          if (typeof assignedProxy.latitude === 'number' && typeof assignedProxy.longitude === 'number') {
            nextFp.geolocationLat = assignedProxy.latitude;
            nextFp.geolocationLon = assignedProxy.longitude;
          }
          patch.fingerprint = nextFp;
        }
      }

      updateProfile(existing.id, patch);
      updated++;
    }
  });
  tx();
  return { updated };
}

export function upsertCloudSyncedProfile(
  profile: ProfileRecord,
  cookies: unknown[] | null
): void {
  const db = getDb();
  const existing = getProfileById(profile.id);
  const now = new Date().toISOString();
  const encryptedCookies = cookies && cookies.length > 0 ? encryptPayload(JSON.stringify(cookies)) : null;

  if (existing) {
    db.prepare(
      `UPDATE profiles SET
        name = ?, tags_json = ?, notes = ?, auto_match_proxy_geo = ?,
        fingerprint_json = ?, startup_url = ?, encrypted_cookies = COALESCE(?, encrypted_cookies),
        deleted_at = NULL, updated_at = ?
       WHERE id = ?`
    ).run(
      profile.name,
      JSON.stringify(profile.tags || []),
      profile.notes || '',
      profile.autoMatchProxyGeo ? 1 : 0,
      JSON.stringify(profile.fingerprint),
      profile.startupUrl || 'https://browserleaks.com/javascript',
      encryptedCookies,
      profile.updatedAt || now,
      profile.id
    );
  } else {
    db.prepare(
      `INSERT INTO profiles (
        id, name, group_id, tags_json, notes, proxy_id, auto_match_proxy_geo,
        fingerprint_json, startup_url, encrypted_cookies, created_at, updated_at
      ) VALUES (?, ?, NULL, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`
    ).run(
      profile.id,
      profile.name,
      JSON.stringify(profile.tags || []),
      profile.notes || '',
      profile.autoMatchProxyGeo ? 1 : 0,
      JSON.stringify(profile.fingerprint),
      profile.startupUrl || 'https://browserleaks.com/javascript',
      encryptedCookies,
      profile.createdAt || now,
      profile.updatedAt || now
    );
  }
}

export function bulkImportProfiles(items: ProfileInput[]): ProfileRecord[] {
  const db = getDb();
  const created: ProfileRecord[] = [];
  const runTx = db.transaction((list: ProfileInput[]) => {
    for (const item of list) {
      created.push(createProfile(item));
    }
  });
  runTx(items);
  return created;
}

/**
 * High-speed transactional mass generator (1..1000 profiles in one click).
 * Uses cryptographic randomness per profile to guarantee zero duplicate seeds
 * across Canvas, WebGL, and Audio fingerprints, with strict WebRTC anti-leak defaults.
 */
export function massCreateProfiles(input: MassCreateInput): {
  created: number;
  profiles: ProfileRecord[];
} {
  const count = Math.min(1000, Math.max(1, Math.floor(Number(input.count) || 1)));
  const prefix = (input.namePrefix || 'Account').trim() || 'Account';
  const startIndex = Math.max(1, Math.floor(Number(input.startIndex) || 1));
  const padWidth = Math.max(3, String(startIndex + count - 1).length);
  const autoMatchProxyGeo = input.autoMatchProxyGeo !== false;
  const startupUrl = (input.startupUrl || 'https://browserleaks.com/webrtc').trim();
  const tags = Array.isArray(input.tags) ? input.tags.filter(Boolean) : [];
  const notes = input.notes ?? '';

  const db = getDb();
  const allProxies = listProxies();
  let proxyPool: ProxyRecord[] = [];

  if (input.proxyStrategy === 'round_robin') {
    proxyPool = allProxies;
  } else if (input.proxyStrategy === 'round_robin_online') {
    proxyPool = allProxies.filter((p) => p.status === 'online');
  } else if (input.proxyStrategy === 'unique_unused') {
    const usedRows = db
      .prepare('SELECT DISTINCT proxy_id FROM profiles WHERE proxy_id IS NOT NULL')
      .all() as Array<{ proxy_id: string }>;
    const usedSet = new Set(usedRows.map((r) => r.proxy_id));
    proxyPool = allProxies.filter((p) => !usedSet.has(p.id));
  }

  const pickOs = (idx: number): OSPlatform => {
    if (
      input.osStrategy === 'Windows' ||
      input.osStrategy === 'macOS' ||
      input.osStrategy === 'Linux' ||
      input.osStrategy === 'Android' ||
      input.osStrategy === 'iOS'
    ) {
      return input.osStrategy;
    }
    const rnd = crypto.randomBytes(1)[0];
    if (input.osStrategy === 'mobile_all') {
      return (rnd + idx) % 100 < 55 ? 'Android' : 'iOS';
    }
    if (input.osStrategy === 'mixed_win_mac') {
      // Realistic ~68% Windows / ~32% macOS distribution
      return (rnd + idx) % 100 < 68 ? 'Windows' : 'macOS';
    }
    // 'all': Windows / macOS / Linux
    const pool: OSPlatform[] = ['Windows', 'Windows', 'macOS', 'Linux'];
    return pool[rnd % pool.length];
  };

  const usedCanvasSeeds = new Set<number>();
  const usedWebglSeeds = new Set<number>();
  const usedAudioSeeds = new Set<number>();

  const nextUniqueSeed = (seen: Set<number>): number => {
    for (let attempt = 0; attempt < 20; attempt++) {
      const candidate = (crypto.randomBytes(4).readUInt32BE(0) & 0x7fffffff) || 1;
      if (!seen.has(candidate)) {
        seen.add(candidate);
        return candidate;
      }
    }
    const fallback = (Date.now() ^ crypto.randomBytes(4).readUInt32BE(0)) & 0x7fffffff || 1;
    seen.add(fallback);
    return fallback;
  };

  const insertStmt = db.prepare(
    `INSERT INTO profiles (
      id, name, group_id, tags_json, notes, proxy_id, auto_match_proxy_geo,
      fingerprint_json, startup_url, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const createdIds: string[] = [];
  const baseTime = new Date().toISOString();

  const runBatch = db.transaction(() => {
    for (let i = 0; i < count; i++) {
      const numLabel = String(startIndex + i).padStart(padWidth, '0');
      const name = `${prefix} ${numLabel}`;
      const id = `gp-${uuidv4().slice(0, 8)}`;
      const os = pickOs(i);
      const cryptoSeed = crypto.randomBytes(4).readUInt32BE(0);
      const fp = generateCoherentFingerprint(os, cryptoSeed);

      // Guarantee unique per-profile noise seeds across the entire batch
      fp.canvasSeed = nextUniqueSeed(usedCanvasSeeds);
      fp.webglSeed = nextUniqueSeed(usedWebglSeeds);
      fp.audioSeed = nextUniqueSeed(usedAudioSeeds);
      fp.webrtcMode = input.webrtcMode || 'Disabled';

      // Assign proxy according to selected strategy
      let assignedProxy: ProxyRecord | null = null;
      if (proxyPool.length > 0) {
        if (input.proxyStrategy === 'unique_unused') {
          assignedProxy = i < proxyPool.length ? proxyPool[i] : null;
        } else {
          assignedProxy = proxyPool[i % proxyPool.length];
        }
      }

      if (assignedProxy && autoMatchProxyGeo) {
        if (assignedProxy.timezone) fp.timezone = assignedProxy.timezone;
        if (typeof assignedProxy.latitude === 'number' && typeof assignedProxy.longitude === 'number') {
          fp.geolocationLat = assignedProxy.latitude;
          fp.geolocationLon = assignedProxy.longitude;
        }
        if (assignedProxy.externalIp && fp.webrtcMode === 'Altered') {
          fp.webrtcPublicIp = assignedProxy.externalIp;
        }
      }

      insertStmt.run(
        id,
        name,
        input.groupId ?? null,
        JSON.stringify(tags),
        notes,
        assignedProxy?.id ?? null,
        autoMatchProxyGeo ? 1 : 0,
        JSON.stringify(fp),
        startupUrl,
        baseTime,
        baseTime
      );
      createdIds.push(id);
    }
  });

  runBatch();

  const createdSet = new Set(createdIds);
  const profiles = listProfiles().filter((p) => createdSet.has(p.id));
  return { created: createdIds.length, profiles };
}

export function markProfileOpened(id: string): void {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare('UPDATE profiles SET last_opened_at = ?, updated_at = ? WHERE id = ?').run(
    now,
    now,
    id
  );
}

export function saveEncryptedCookies(id: string, cookies: unknown[]): void {
  const db = getDb();
  const encrypted = encryptPayload(JSON.stringify(cookies));
  db.prepare('UPDATE profiles SET encrypted_cookies = ?, updated_at = ? WHERE id = ?').run(
    encrypted,
    new Date().toISOString(),
    id
  );
}

export function loadEncryptedCookies(id: string): unknown[] | null {
  const db = getDb();
  const row = db
    .prepare('SELECT encrypted_cookies FROM profiles WHERE id = ?')
    .get(id) as { encrypted_cookies: string | null } | undefined;
  if (!row?.encrypted_cookies) return null;
  try {
    return JSON.parse(decryptPayload(row.encrypted_cookies)) as unknown[];
  } catch {
    return null;
  }
}
