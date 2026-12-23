/** The voice tables follow the shared connection: a new one gets them too. */
import Database from 'better-sqlite3';
import { expect, it, vi } from 'vitest';

const shared = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('@/lib/db', () => ({ getDb: () => shared.db }));
import { getVoiceDb } from '@/lib/voice/conn';
import { listVoices } from '@/lib/voice/voice-db';

it('makes the voice tables on every connection it is given, not once per process', () => {
  for (let i = 0; i < 2; i++) {
    const db = new Database(':memory:');
    shared.db = db;
    getVoiceDb();
    const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((t) => t.name);
    expect(tables).toEqual(expect.arrayContaining(['voice_voices', 'voice_cast_rounds']));
    expect(listVoices(db, 'gtai')).toEqual([]);
    db.close();
  }
});
