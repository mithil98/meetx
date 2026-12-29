// Meetings are kept in one small SQLite file, so links still work after a restart.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Settings } from '../../shared/types.ts';
import { config } from './config.ts';

export type Meeting = {
  code: string;
  title: string;
  hostKeyHash: string;
  settings: Settings;
  /** Identities of the hosts and the people who were removed. */
  hosts: string[];
  removed: string[];
};

const KEEP_DAYS = 90;

mkdirSync(config.dataFolder, { recursive: true });
const db = new DatabaseSync(join(config.dataFolder, 'meetx.db'));
db.exec('CREATE TABLE IF NOT EXISTS meetings (code TEXT PRIMARY KEY, data TEXT NOT NULL, used_at INTEGER NOT NULL)');
db.prepare('DELETE FROM meetings WHERE used_at < ?').run(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000);

const read = db.prepare('SELECT data FROM meetings WHERE code = ?');
const write = db.prepare('INSERT OR REPLACE INTO meetings (code, data, used_at) VALUES (?, ?, ?)');

export function findMeeting(code: string): Meeting | undefined {
  const row = read.get(code) as { data: string } | undefined;
  return row && (JSON.parse(row.data) as Meeting);
}

export function saveMeeting(meeting: Meeting): void {
  write.run(meeting.code, JSON.stringify(meeting), Date.now());
}
