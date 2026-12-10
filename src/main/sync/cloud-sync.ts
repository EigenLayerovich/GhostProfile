import crypto from 'node:crypto';
import type { CloudSyncStatus, ProfileRecord, TeamMemberRecord, TeamRole } from '@shared/types';
import { authManager } from '../auth/auth-manager';
import {
  listProfiles,
  loadEncryptedCookies,
  upsertCloudSyncedProfile,
} from '../db/profiles-repo';

interface SyncedEnvelope {
  profile: ProfileRecord;
  cookies: unknown[] | null;
}

function deriveWorkspaceKey(ownerId: string): Buffer {
  return crypto.scryptSync(`ghostprofile-e2e-v1:${ownerId}`, 'ghostprofile-cloud-salt-v1', 32);
}

function encryptForCloud(ownerId: string, payload: SyncedEnvelope): string {
  const key = deriveWorkspaceKey(ownerId);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return JSON.stringify({
    v: 1,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: encrypted.toString('base64'),
  });
}

function decryptFromCloud(ownerId: string, ciphertext: string): SyncedEnvelope | null {
  try {
    const key = deriveWorkspaceKey(ownerId);
    const parsed = JSON.parse(ciphertext) as { iv: string; tag: string; data: string };
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(parsed.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(parsed.tag, 'base64'));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(parsed.data, 'base64')),
      decipher.final(),
    ]).toString('utf8');
    return JSON.parse(plain) as SyncedEnvelope;
  } catch {
    return null;
  }
}

async function saasFetch<T>(
  endpoint: string,
  options: { method?: 'GET' | 'POST' | 'DELETE'; body?: unknown } = {}
): Promise<T> {
  const state = authManager.getState();
  const token = authManager.getToken();
  if (!state.authenticated || !token || state.serverUrl.startsWith('local://')) {
    throw new Error('Cloud Sync & Team Sharing require signing in to the GhostProfile SaaS server.');
  }

  const res = await fetch(`${state.serverUrl}${endpoint}`, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(json.error || `Cloud Sync error (HTTP ${res.status})`);
  }
  return json;
}

export async function pushCloudSync(): Promise<CloudSyncStatus> {
  const state = authManager.getState();
  if (!state.user) throw new Error('Sign in required for Cloud Sync');

  const localProfiles = listProfiles();
  const encryptedBatch = localProfiles.map((profile) => {
    const cookies = loadEncryptedCookies(profile.id);
    return {
      profileId: profile.id,
      ciphertext: encryptForCloud(state.user!.id, { profile, cookies }),
      updatedAt: profile.updatedAt,
    };
  });

  const res = await saasFetch<{ pushed: number; syncedAt: string }>('/api/sync/push', {
    method: 'POST',
    body: { profiles: encryptedBatch },
  });

  return {
    lastSyncedAt: res.syncedAt,
    pushedCount: res.pushed,
  };
}

export async function pullCloudSync(): Promise<CloudSyncStatus> {
  const res = await saasFetch<{
    profiles: Array<{ profileId: string; ownerId: string; ciphertext: string; updatedAt: string }>;
    syncedAt: string;
  }>('/api/sync/pull');

  let pulled = 0;
  for (const item of res.profiles || []) {
    const envelope = decryptFromCloud(item.ownerId, item.ciphertext);
    if (envelope?.profile) {
      upsertCloudSyncedProfile(envelope.profile, envelope.cookies ?? null);
      pulled++;
    }
  }

  return {
    lastSyncedAt: res.syncedAt,
    pulledCount: pulled,
    cloudProfileCount: (res.profiles || []).length,
  };
}

export async function listTeamMembers(): Promise<TeamMemberRecord[]> {
  const state = authManager.getState();
  if (!state.authenticated || !authManager.getToken() || state.serverUrl.startsWith('local://')) {
    return [];
  }
  const res = await saasFetch<{ members: TeamMemberRecord[] }>('/api/team/members');
  return res.members || [];
}

export async function inviteTeamMember(email: string, role: TeamRole): Promise<TeamMemberRecord> {
  const res = await saasFetch<{ member: TeamMemberRecord }>('/api/team/members', {
    method: 'POST',
    body: { email, role },
  });
  return res.member;
}

export async function removeTeamMember(memberId: string): Promise<{ removed: boolean }> {
  return saasFetch<{ removed: boolean }>(
    `/api/team/members?id=${encodeURIComponent(memberId)}`,
    { method: 'DELETE' }
  );
}
