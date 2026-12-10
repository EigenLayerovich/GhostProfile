import { v4 as uuidv4 } from 'uuid';
import type { RpaAction, RpaScriptRecord } from '@shared/types';
import { getDb } from './database';

interface RpaRow {
  id: string;
  name: string;
  description: string;
  actions_json: string;
  created_at: string;
  updated_at: string;
}

function mapScript(row: RpaRow): RpaScriptRecord {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    actions: JSON.parse(row.actions_json || '[]') as RpaAction[],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listRpaScripts(): RpaScriptRecord[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM rpa_scripts ORDER BY updated_at DESC').all() as RpaRow[];
  return rows.map(mapScript);
}

export function getRpaScriptById(id: string): RpaScriptRecord | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM rpa_scripts WHERE id = ?').get(id) as RpaRow | undefined;
  return row ? mapScript(row) : null;
}

export function saveRpaScript(input: {
  id?: string;
  name: string;
  description: string;
  actions: RpaAction[];
}): RpaScriptRecord {
  const db = getDb();
  const now = new Date().toISOString();
  const name = input.name.trim() || 'Untitled RPA Script';

  if (input.id && getRpaScriptById(input.id)) {
    db.prepare(
      `UPDATE rpa_scripts SET name = ?, description = ?, actions_json = ?, updated_at = ? WHERE id = ?`
    ).run(name, input.description || '', JSON.stringify(input.actions), now, input.id);
    return getRpaScriptById(input.id)!;
  }

  const id = input.id || `rpa-${uuidv4().slice(0, 8)}`;
  db.prepare(
    `INSERT INTO rpa_scripts (id, name, description, actions_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, name, input.description || '', JSON.stringify(input.actions), now, now);
  return getRpaScriptById(id)!;
}

export function deleteRpaScript(id: string): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM rpa_scripts WHERE id = ?').run(id);
  return res.changes > 0;
}
