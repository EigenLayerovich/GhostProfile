import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

let dbInstance: Database.Database | null = null;
let dataDirPath: string | null = null;
let encryptionKey: Buffer | null = null;

function resolveDataDir(customBaseDir?: string): string {
  if (customBaseDir) return customBaseDir;
  if (process.env.GHOSTPROFILE_DATA_DIR) return process.env.GHOSTPROFILE_DATA_DIR;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { app } = require('electron');
    if (app && typeof app.getPath === 'function') {
      return path.join(app.getPath('userData'), 'ghostprofile-data');
    }
  } catch {
    // Running outside Electron (e.g., CLI verification script)
  }
  return path.resolve(process.cwd(), '.ghostprofile-data');
}

function loadOrCreateMasterKey(dir: string): Buffer {
  const keyFile = path.join(dir, '.master.key');
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { safeStorage } = require('electron');
    if (safeStorage && safeStorage.isEncryptionAvailable()) {
      if (fs.existsSync(keyFile)) {
        const encrypted = fs.readFileSync(keyFile);
        const decryptedHex = safeStorage.decryptString(encrypted);
        return Buffer.from(decryptedHex, 'hex');
      }
      const rawKey = crypto.randomBytes(32);
      const encrypted = safeStorage.encryptString(rawKey.toString('hex'));
      fs.writeFileSync(keyFile, encrypted, { mode: 0o600 });
      return rawKey;
    }
  } catch {
    // Fallback to local key file when safeStorage is unavailable
  }

  const fallbackFile = path.join(dir, '.master.local.key');
  if (fs.existsSync(fallbackFile)) {
    return Buffer.from(fs.readFileSync(fallbackFile, 'utf8').trim(), 'hex');
  }
  const rawKey = crypto.randomBytes(32);
  fs.writeFileSync(fallbackFile, rawKey.toString('hex'), { mode: 0o600 });
  return rawKey;
}

export function getDataDir(): string {
  if (!dataDirPath) {
    dataDirPath = resolveDataDir();
    fs.mkdirSync(dataDirPath, { recursive: true });
  }
  return dataDirPath;
}

export function initDatabase(customBaseDir?: string): Database.Database {
  if (dbInstance) return dbInstance;

  dataDirPath = resolveDataDir(customBaseDir);
  fs.mkdirSync(dataDirPath, { recursive: true });
  fs.mkdirSync(path.join(dataDirPath, 'profiles'), { recursive: true });

  encryptionKey = loadOrCreateMasterKey(dataDirPath);

  const dbPath = path.join(dataDirPath, 'ghostprofile.db');
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  runMigrations(db);
  dbInstance = db;
  return db;
}

export function getDb(): Database.Database {
  if (!dbInstance) {
    return initDatabase();
  }
  return dbInstance;
}

export function closeDatabase(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

export function encryptPayload(plaintext: string): string {
  if (!encryptionKey) {
    initDatabase();
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey!, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return JSON.stringify({
    v: 1,
    iv: iv.toString('base64'),
    tag: authTag.toString('base64'),
    data: encrypted.toString('base64'),
  });
}

export function decryptPayload(serialized: string): string {
  if (!encryptionKey) {
    initDatabase();
  }
  const parsed = JSON.parse(serialized) as { v: number; iv: string; tag: string; data: string };
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    encryptionKey!,
    Buffer.from(parsed.iv, 'base64')
  );
  decipher.setAuthTag(Buffer.from(parsed.tag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(parsed.data, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

const SECRET_PREFIX = 'enc:v1:';

export function encryptSecretField(plaintext: string): string {
  if (!plaintext) return '';
  if (plaintext.startsWith(SECRET_PREFIX)) return plaintext;
  return SECRET_PREFIX + encryptPayload(plaintext);
}

export function decryptSecretField(stored: string | null | undefined): string {
  if (!stored) return '';
  if (!stored.startsWith(SECRET_PREFIX)) return stored;
  try {
    return decryptPayload(stored.slice(SECRET_PREFIX.length));
  } catch {
    return '';
  }
}

function runMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS groups (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      color TEXT NOT NULL DEFAULT '#6366f1',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS proxies (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      protocol TEXT NOT NULL DEFAULT 'http',
      host TEXT NOT NULL,
      port INTEGER NOT NULL,
      username TEXT NOT NULL DEFAULT '',
      password TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'unchecked',
      latency_ms INTEGER,
      external_ip TEXT,
      country TEXT,
      country_code TEXT,
      city TEXT,
      timezone TEXT,
      latitude REAL,
      longitude REAL,
      last_checked_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      group_id TEXT REFERENCES groups(id) ON DELETE SET NULL,
      tags_json TEXT NOT NULL DEFAULT '[]',
      notes TEXT NOT NULL DEFAULT '',
      proxy_id TEXT REFERENCES proxies(id) ON DELETE SET NULL,
      auto_match_proxy_geo INTEGER NOT NULL DEFAULT 1,
      fingerprint_json TEXT NOT NULL,
      startup_url TEXT NOT NULL DEFAULT 'https://browserleaks.com/javascript',
      encrypted_cookies TEXT,
      deleted_at TEXT,
      last_opened_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS extensions (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      version TEXT NOT NULL DEFAULT '1.0',
      description TEXT NOT NULL DEFAULT '',
      path TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rpa_scripts (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      actions_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_profiles_group_id ON profiles(group_id);
    CREATE INDEX IF NOT EXISTS idx_profiles_proxy_id ON profiles(proxy_id);
  `);

  // Safe schema migrations for existing DBs
  const ensureColumn = (table: string, col: string, def: string) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
    }
  };
  ensureColumn('profiles', 'deleted_at', 'TEXT');
  ensureColumn('profiles', 'bookmarks_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn('profiles', 'account_vault_enc', 'TEXT');
  ensureColumn('groups', 'default_bookmarks_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn('proxies', 'rotation_url', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('proxies', 'expires_at', 'TEXT');
  ensureColumn('extensions', 'scope', "TEXT NOT NULL DEFAULT 'global'");
  ensureColumn('extensions', 'scope_ids_json', "TEXT NOT NULL DEFAULT '[]'");

  // Encrypt any legacy plaintext proxy passwords at rest automatically
  const legacyProxies = db
    .prepare("SELECT id, password FROM proxies WHERE password != '' AND password NOT LIKE 'enc:v1:%'")
    .all() as Array<{ id: string; password: string }>;
  if (legacyProxies.length > 0) {
    const upd = db.prepare('UPDATE proxies SET password = ? WHERE id = ?');
    const tx = db.transaction(() => {
      for (const row of legacyProxies) {
        upd.run(encryptSecretField(row.password), row.id);
      }
    });
    tx();
  }

  // Auto-purge profiles that have been in Trash for > 7 days
  const sevenDaysAgo = new Date(Date.now() - 7 * 86400 * 1000).toISOString();
  const expiredTrashed = db
    .prepare('SELECT id FROM profiles WHERE deleted_at IS NOT NULL AND deleted_at < ?')
    .all(sevenDaysAgo) as Array<{ id: string }>;
  if (expiredTrashed.length > 0) {
    const delStmt = db.prepare('DELETE FROM profiles WHERE id = ?');
    for (const row of expiredTrashed) {
      delStmt.run(row.id);
      if (dataDirPath) {
        fs.rmSync(path.join(dataDirPath, 'profiles', row.id), { recursive: true, force: true });
      }
    }
  }

  // Seed default groups & sample RPA script on first run
  const groupCount = db.prepare('SELECT COUNT(*) as count FROM groups').get() as { count: number };
  if (groupCount.count === 0) {
    const now = new Date().toISOString();
    const insertGroup = db.prepare(
      'INSERT INTO groups (id, name, color, created_at) VALUES (?, ?, ?, ?)'
    );
    insertGroup.run('grp-default', 'General', '#6366f1', now);
    insertGroup.run('grp-ads', 'Ad Accounts', '#10b981', now);
    insertGroup.run('grp-ecom', 'E-Commerce', '#f59e0b', now);
    insertGroup.run('grp-qa', 'QA & Testing', '#06b6d4', now);
  }

  const rpaCount = db.prepare('SELECT COUNT(*) as count FROM rpa_scripts').get() as { count: number };
  if (rpaCount.count === 0) {
    const now = new Date().toISOString();
    const defaultActions = [
      { id: 'act-1', type: 'navigate', value: 'https://browserleaks.com/canvas' },
      { id: 'act-2', type: 'wait', delayMs: 2500 },
      { id: 'act-3', type: 'navigate', value: 'https://browserleaks.com/webgl' },
      { id: 'act-4', type: 'wait', delayMs: 2000 },
    ];
    db.prepare(
      'INSERT INTO rpa_scripts (id, name, description, actions_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      'rpa-fingerprint-check',
      'Fingerprint Smoke Audit',
      'Navigates selected running profiles through BrowserLeaks Canvas and WebGL checks.',
      JSON.stringify(defaultActions),
      now,
      now
    );
  }
}
