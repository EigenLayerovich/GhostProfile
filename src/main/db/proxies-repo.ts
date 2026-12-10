import { v4 as uuidv4 } from 'uuid';
import type { ProxyCheckResult, ProxyInput, ProxyProtocol, ProxyRecord } from '@shared/types';
import { decryptSecretField, encryptSecretField, getDb } from './database';

interface ProxyRow {
  id: string;
  name: string;
  protocol: ProxyProtocol;
  host: string;
  port: number;
  username: string;
  password: string;
  rotation_url?: string;
  expires_at?: string | null;
  status: 'unchecked' | 'online' | 'offline';
  latency_ms: number | null;
  external_ip: string | null;
  country: string | null;
  country_code: string | null;
  city: string | null;
  timezone: string | null;
  latitude: number | null;
  longitude: number | null;
  last_checked_at: string | null;
  created_at: string;
  updated_at: string;
}

function mapProxy(row: ProxyRow): ProxyRecord {
  return {
    id: row.id,
    name: row.name,
    protocol: row.protocol,
    host: row.host,
    port: row.port,
    username: row.username,
    password: decryptSecretField(row.password),
    rotationUrl: row.rotation_url ?? '',
    expiresAt: row.expires_at ?? null,
    status: row.status,
    latencyMs: row.latency_ms,
    externalIp: row.external_ip,
    country: row.country,
    countryCode: row.country_code,
    city: row.city,
    timezone: row.timezone,
    latitude: row.latitude,
    longitude: row.longitude,
    lastCheckedAt: row.last_checked_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listProxies(): ProxyRecord[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM proxies ORDER BY created_at DESC').all() as ProxyRow[];
  return rows.map(mapProxy);
}

export function getProxyById(id: string): ProxyRecord | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM proxies WHERE id = ?').get(id) as ProxyRow | undefined;
  return row ? mapProxy(row) : null;
}

export function createProxy(input: ProxyInput): ProxyRecord {
  const db = getDb();
  const id = `prx-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  const name = (input.name || `${input.protocol.toUpperCase()} ${input.host}:${input.port}`).trim();
  const protocol: ProxyProtocol = input.protocol || 'http';
  const host = input.host.trim();
  const port = Number(input.port);
  if (!host || !Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error('Invalid proxy host or port');
  }

  db.prepare(
    `INSERT INTO proxies (
      id, name, protocol, host, port, username, password, rotation_url, expires_at, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'unchecked', ?, ?)`
  ).run(
    id,
    name,
    protocol,
    host,
    port,
    input.username ?? '',
    encryptSecretField(input.password ?? ''),
    (input.rotationUrl ?? '').trim(),
    input.expiresAt ?? null,
    now,
    now
  );

  return getProxyById(id)!;
}

export function updateProxy(id: string, input: Partial<ProxyInput>): ProxyRecord {
  const existing = getProxyById(id);
  if (!existing) throw new Error(`Proxy not found: ${id}`);

  const db = getDb();
  const now = new Date().toISOString();
  const protocol = input.protocol ?? existing.protocol;
  const host = (input.host ?? existing.host).trim();
  const port = input.port !== undefined ? Number(input.port) : existing.port;
  const name = (input.name ?? existing.name).trim();
  const username = input.username !== undefined ? input.username : existing.username;
  const password = input.password !== undefined ? input.password : existing.password;
  const rotationUrl = input.rotationUrl !== undefined ? input.rotationUrl.trim() : existing.rotationUrl;
  const expiresAt = input.expiresAt !== undefined ? input.expiresAt : existing.expiresAt;

  db.prepare(
    `UPDATE proxies SET
      name = ?, protocol = ?, host = ?, port = ?, username = ?, password = ?,
      rotation_url = ?, expires_at = ?, updated_at = ?
     WHERE id = ?`
  ).run(name, protocol, host, port, username, encryptSecretField(password), rotationUrl, expiresAt, now, id);

  return getProxyById(id)!;
}

export function saveProxyCheckResult(id: string, result: ProxyCheckResult): ProxyRecord | null {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE proxies SET
      status = ?,
      latency_ms = ?,
      external_ip = ?,
      country = ?,
      country_code = ?,
      city = ?,
      timezone = ?,
      latitude = ?,
      longitude = ?,
      last_checked_at = ?,
      updated_at = ?
     WHERE id = ?`
  ).run(
    result.ok ? 'online' : 'offline',
    result.latencyMs,
    result.externalIp,
    result.country,
    result.countryCode,
    result.city,
    result.timezone,
    result.latitude,
    result.longitude,
    now,
    now,
    id
  );
  return getProxyById(id);
}

export function deleteProxy(id: string): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM proxies WHERE id = ?').run(id);
  return res.changes > 0;
}

/**
 * Parses lines in formats:
 * - host:port
 * - host:port:user:pass
 * - http://user:pass@host:port
 * - socks5://user:pass@host:port
 */
export function parseProxyLine(line: string, defaultProtocol: ProxyProtocol = 'http'): ProxyInput | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;

  if (/^(https?|socks5):\/\//i.test(trimmed)) {
    try {
      const u = new URL(trimmed);
      const protocol = u.protocol.replace(':', '').toLowerCase() as ProxyProtocol;
      const port = Number(u.port || (protocol === 'https' ? 443 : protocol === 'socks5' ? 1080 : 80));
      return {
        protocol,
        host: u.hostname,
        port,
        username: decodeURIComponent(u.username || ''),
        password: decodeURIComponent(u.password || ''),
        name: `${protocol.toUpperCase()} ${u.hostname}:${port}`,
      };
    } catch {
      return null;
    }
  }

  const parts = trimmed.split(':');
  if (parts.length >= 2) {
    const [host, portStr, username = '', ...rest] = parts;
    const password = rest.join(':');
    const port = Number(portStr);
    if (!host || !Number.isInteger(port) || port <= 0 || port > 65535) return null;
    return {
      protocol: defaultProtocol,
      host: host.trim(),
      port,
      username: username.trim(),
      password: password.trim(),
      name: `${defaultProtocol.toUpperCase()} ${host.trim()}:${port}`,
    };
  }
  return null;
}

export function bulkImportProxies(
  rawLines: string,
  defaultProtocol: ProxyProtocol = 'http'
): ProxyRecord[] {
  const created: ProxyRecord[] = [];
  for (const line of rawLines.split(/\r?\n/)) {
    const parsed = parseProxyLine(line, defaultProtocol);
    if (parsed) {
      created.push(createProxy(parsed));
    }
  }
  return created;
}
