/** The holes the Hall counts: only the owner's kinds, apart when a live thought holds one, none from unreadable lore. */
import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import type { FloorGame } from '@/lib/floor/read/game';
import { buildHoles } from '@/lib/floor/read/hall/holes';
import { floorFixture } from '@/lib/floor/fixtures';

const base = (() => { const l = { ...floorFixture('rtai').lore! }; delete l.game; return l; })();
const gap = (id: string, kind: string) => ({ id, kind, title: id, evidence: [] });

function game(lore: unknown, thoughts: { state: string; keys: string[] }[] = []): FloorGame {
  const db = new Database(':memory:');
  db.exec('CREATE TABLE gs_lore (game_id TEXT PRIMARY KEY, body_json TEXT, by TEXT, updated_at TEXT)');
  db.exec('CREATE TABLE gs_thoughts (game_id TEXT, state TEXT, records_json TEXT)');
  if (lore) db.prepare('INSERT INTO gs_lore VALUES (?, ?, ?, ?)').run('g', JSON.stringify(lore), 'agent', '2026-01-01T00:00:00Z');
  for (const t of thoughts) {
    const records = { room: 'codex', roomName: 'Codex / lore', report: 'lore', items: t.keys.map((id) => ({ id, name: id, open: [] })) };
    db.prepare('INSERT INTO gs_thoughts VALUES (?, ?, ?)').run('g', t.state, JSON.stringify(records));
  }
  return { id: 'g', db } as unknown as FloorGame;
}

const lore = { ...base, gaps: [gap('a', 'open-decision'), gap('b', 'unapproved'), gap('c', 'unwritten')] };

describe('buildHoles', () => {
  it('counts decisions and approvals only', () => {
    expect(buildHoles(game(lore))).toEqual({ waiting: 2, withAgent: 0 });
  });

  it('a live thought takes a hole out of waiting; an ended one does not', () => {
    expect(buildHoles(game(lore, [{ state: 'running', keys: ['hole:a'] }, { state: 'done', keys: ['hole:b'] }]))).toEqual({ waiting: 1, withAgent: 1, only: 'b' });
  });

  it('has no number without lore, with unreadable lore or with no such hole', () => {
    expect(buildHoles(game(null))).toBeUndefined();
    expect(buildHoles(game({ old: true }))).toBeUndefined();
    expect(buildHoles(game({ ...base, gaps: [gap('c', 'unwritten')] }))).toBeUndefined();
  });
});
