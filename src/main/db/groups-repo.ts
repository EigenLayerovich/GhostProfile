import { v4 as uuidv4 } from 'uuid';
import type { BookmarkEntry, GroupRecord } from '@shared/types';
import { getDb } from './database';

interface GroupRow {
  id: string;
  name: string;
  color: string;
  default_bookmarks_json?: string;
  created_at: string;
}

function mapGroup(row: GroupRow): GroupRecord {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    defaultBookmarks: JSON.parse(row.default_bookmarks_json || '[]') as BookmarkEntry[],
    createdAt: row.created_at,
  };
}

export function listGroups(): GroupRecord[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM groups ORDER BY created_at ASC').all() as GroupRow[];
  return rows.map(mapGroup);
}

export function getGroupById(id: string): GroupRecord | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM groups WHERE id = ?').get(id) as GroupRow | undefined;
  return row ? mapGroup(row) : null;
}

export function createGroup(name: string, color = '#6366f1'): GroupRecord {
  const db = getDb();
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Group name is required');
  const id = `grp-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO groups (id, name, color, default_bookmarks_json, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(id, trimmed, color, '[]', now);
  return { id, name: trimmed, color, defaultBookmarks: [], createdAt: now };
}

export function updateGroupBookmarks(id: string, bookmarks: BookmarkEntry[]): GroupRecord {
  const db = getDb();
  const clean = bookmarks
    .filter((b) => b.url?.trim())
    .map((b) => ({ name: (b.name || b.url).trim(), url: b.url.trim() }));
  db.prepare('UPDATE groups SET default_bookmarks_json = ? WHERE id = ?').run(
    JSON.stringify(clean),
    id
  );
  const group = getGroupById(id);
  if (!group) throw new Error(`Group not found: ${id}`);
  return group;
}

export function deleteGroup(id: string): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM groups WHERE id = ?').run(id);
  return res.changes > 0;
}
