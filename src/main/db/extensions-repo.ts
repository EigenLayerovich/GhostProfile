import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import type { ExtensionRecord, ExtensionScope } from '@shared/types';
import { getDataDir, getDb } from './database';

interface ExtensionRow {
  id: string;
  name: string;
  version: string;
  description: string;
  path: string;
  enabled: number;
  scope?: string;
  scope_ids_json?: string;
  created_at: string;
}

function mapExt(row: ExtensionRow): ExtensionRecord {
  const scope = (row.scope === 'groups' || row.scope === 'profiles' ? row.scope : 'global') as ExtensionScope;
  return {
    id: row.id,
    name: row.name,
    version: row.version,
    description: row.description,
    path: row.path,
    enabled: row.enabled === 1,
    scope,
    scopeIds: JSON.parse(row.scope_ids_json || '[]') as string[],
    createdAt: row.created_at,
  };
}

function getExtensionsStorageDir(): string {
  const dir = path.join(getDataDir(), 'extensions', 'installed');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function findManifestDir(root: string, depth = 3): string | null {
  if (depth < 0 || !fs.existsSync(root)) return null;
  if (fs.existsSync(path.join(root, 'manifest.json'))) return root;
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      const found = findManifestDir(path.join(root, entry.name), depth - 1);
      if (found) return found;
    }
  }
  return null;
}

function extractArchiveTo(archivePath: string, destDir: string): Promise<void> {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(destDir, { recursive: true });
    let zipSource = archivePath;
    let tempZip: string | null = null;

    // Handle Chrome .crx2 / .crx3 binary headers by stripping bytes before the PK\x03\x04 ZIP header
    if (archivePath.toLowerCase().endsWith('.crx')) {
      const buf = fs.readFileSync(archivePath);
      const pkIdx = buf.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
      if (pkIdx < 0) {
        return reject(new Error('Invalid .crx archive (ZIP header not found)'));
      }
      tempZip = path.join(os.tmpdir(), `gp-crx-${Date.now()}.zip`);
      fs.writeFileSync(tempZip, buf.subarray(pkIdx));
      zipSource = tempZip;
    }

    const cleanup = () => {
      if (tempZip) fs.rmSync(tempZip, { force: true });
    };

    const cmd = os.platform() === 'win32' ? 'tar.exe' : 'unzip';
    const args = os.platform() === 'win32' ? ['-xf', zipSource, '-C', destDir] : ['-q', '-o', zipSource, '-d', destDir];
    const child = spawn(cmd, args, { stdio: 'ignore', windowsHide: true });
    child.on('error', (err) => {
      cleanup();
      reject(err);
    });
    child.on('close', (code) => {
      cleanup();
      if (code === 0) resolve();
      else reject(new Error(`Failed to extract extension archive (exit code ${code})`));
    });
  });
}

export function listExtensions(): ExtensionRecord[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM extensions ORDER BY created_at DESC').all() as ExtensionRow[];
  return rows.map(mapExt);
}

export function listEnabledExtensionPaths(context?: { profileId?: string; groupId?: string | null }): string[] {
  return listExtensions()
    .filter((e) => {
      if (!e.enabled || !fs.existsSync(path.join(e.path, 'manifest.json'))) return false;
      if (!context || e.scope === 'global') return true;
      if (e.scope === 'groups') {
        return Boolean(context.groupId && e.scopeIds.includes(context.groupId));
      }
      if (e.scope === 'profiles') {
        return Boolean(context.profileId && e.scopeIds.includes(context.profileId));
      }
      return true;
    })
    .map((e) => e.path);
}

export function setExtensionScope(
  id: string,
  scope: ExtensionScope,
  scopeIds: string[]
): ExtensionRecord {
  const db = getDb();
  const cleanIds = scope === 'global' ? [] : Array.from(new Set(scopeIds.filter(Boolean)));
  db.prepare('UPDATE extensions SET scope = ?, scope_ids_json = ? WHERE id = ?').run(
    scope,
    JSON.stringify(cleanIds),
    id
  );
  const row = db.prepare('SELECT * FROM extensions WHERE id = ?').get(id) as ExtensionRow | undefined;
  if (!row) throw new Error(`Extension not found: ${id}`);
  return mapExt(row);
}

export async function addExtensionFromPath(sourcePath: string): Promise<ExtensionRecord> {
  const trimmed = sourcePath.trim();
  if (!trimmed || !fs.existsSync(trimmed)) {
    throw new Error(`Extension path not found: ${trimmed}`);
  }

  const id = `ext-${uuidv4().slice(0, 8)}`;
  const destRoot = path.join(getExtensionsStorageDir(), id);
  const stat = fs.statSync(trimmed);

  if (stat.isDirectory()) {
    fs.cpSync(trimmed, destRoot, { recursive: true });
  } else if (trimmed.toLowerCase().endsWith('.zip') || trimmed.toLowerCase().endsWith('.crx')) {
    await extractArchiveTo(trimmed, destRoot);
  } else {
    throw new Error('Select an unpacked extension folder, .zip, or .crx file');
  }

  const manifestDir = findManifestDir(destRoot);
  if (!manifestDir) {
    fs.rmSync(destRoot, { recursive: true, force: true });
    throw new Error('No manifest.json found inside the selected extension');
  }

  const manifest = JSON.parse(
    fs.readFileSync(path.join(manifestDir, 'manifest.json'), 'utf8')
  ) as { name?: string; version?: string; description?: string };

  const name =
    manifest.name && !manifest.name.startsWith('__MSG_')
      ? manifest.name
      : path.basename(trimmed, path.extname(trimmed));
  const version = manifest.version || '1.0';
  const description =
    manifest.description && !manifest.description.startsWith('__MSG_')
      ? manifest.description
      : 'Loaded automatically into launched browser profiles.';
  const now = new Date().toISOString();

  const db = getDb();
  db.prepare(
    `INSERT INTO extensions (id, name, version, description, path, enabled, created_at)
     VALUES (?, ?, ?, ?, ?, 1, ?)`
  ).run(id, name, version, description, manifestDir, now);

  const row = db.prepare('SELECT * FROM extensions WHERE id = ?').get(id) as ExtensionRow;
  return mapExt(row);
}

export function toggleExtension(id: string, enabled: boolean): ExtensionRecord {
  const db = getDb();
  db.prepare('UPDATE extensions SET enabled = ? WHERE id = ?').run(enabled ? 1 : 0, id);
  const row = db.prepare('SELECT * FROM extensions WHERE id = ?').get(id) as ExtensionRow | undefined;
  if (!row) throw new Error(`Extension not found: ${id}`);
  return mapExt(row);
}

export function deleteExtension(id: string): boolean {
  const db = getDb();
  const row = db.prepare('SELECT * FROM extensions WHERE id = ?').get(id) as ExtensionRow | undefined;
  const res = db.prepare('DELETE FROM extensions WHERE id = ?').run(id);
  if (row) {
    const extRoot = path.join(getExtensionsStorageDir(), id);
    fs.rmSync(extRoot, { recursive: true, force: true });
  }
  return res.changes > 0;
}
