import { v4 as uuidv4 } from 'uuid';
import type { GroupRecord } from '@shared/types';
import { getDb } from './database';

interface GroupRow {
  id: string;
  name: string;
  color: string;
  created_at: string;
}

function mapGroup(row: GroupRow): GroupRecord {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    createdAt: row.created_at,
  };
}

export function listGroups(): GroupRecord[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM groups ORDER BY created_at ASC').all() as GroupRow[];
  return rows.map(mapGroup);
}

export function createGroup(name: string, color = '#6366f1'): GroupRecord {
  const db = getDb();
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Group name is required');
  const id = `grp-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare('INSERT INTO groups (id, name, color, created_at) VALUES (?, ?, ?, ?)').run(
    id,
    trimmed,
    color,
    now
  );
  return { id, name: trimmed, color, createdAt: now };
}

export function deleteGroup(id: string): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM groups WHERE id = ?').run(id);
  return res.changes > 0;
}
