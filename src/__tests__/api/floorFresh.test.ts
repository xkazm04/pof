/**
 * A kept page is never an old page. After a row of each table changes, every read of the Floor Plan is asked for twice:
 * as it is served, and again when everything kept was voided. Both must say the same. A write to another game voids nothing.
 *
 * `FLOOR_FRESH_DB=<copy of a filled database> FLOOR_FRESH_GAME=<id>` runs the same on real data (never on the owner's own file).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-floor-fresh-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  delete process.env.POF_OPERATOR_TOKEN;
  return dir;
});

import { GET as DIRECTORY } from '@/app/api/games/[gameId]/floor/directory/route';
import { GET as HALL } from '@/app/api/games/[gameId]/floor/hall/route';
import { GET as ROOM } from '@/app/api/games/[gameId]/floor/l1/[room]/route';
import { GET as PAGE } from '@/app/api/games/[gameId]/floor/l2/[kind]/[key]/route';
import { GET as PAGES } from '@/app/api/games/[gameId]/floor/l2/route';
import { GET as LORE } from '@/app/api/games/[gameId]/floor/lore/route';
import { GET as COMBAT } from '@/app/api/games/[gameId]/floor/combat/route';
import { GET as STORY } from '@/app/api/games/[gameId]/floor/story/route';
import { GET as PLAN } from '@/app/api/games/[gameId]/floor/route';
import { POST } from '@/app/api/games/[gameId]/status/write/route';
import { measuringDone } from '@/lib/floor/read/measuring';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { registerGame } from '@/lib/games/registered/registeredGames';

const real = process.env.FLOOR_FRESH_DB, G = process.env.FLOOR_FRESH_GAME ?? 'fog-game', OTHER = real ? 'perf-other' : 'other-game';
let other: Database.Database, reads: [string, () => Promise<Response>][] = [];

const at = (game: string, q: string) => new NextRequest(`http://localhost:3000/api/games/${game}/${q}`);
const ctx = <T extends object>(more: T = {} as T) => ({ params: Promise.resolve({ gameId: G, ...more }) });
const write = async (game: string, body: object) => {
  const r = await POST(new NextRequest(`http://localhost:3000/api/games/${game}/status/write`, { method: 'POST', body: JSON.stringify({ by: 'test', ...body }), headers: { 'content-type': 'application/json', host: 'localhost:3000' } }), { params: Promise.resolve({ gameId: game }) });
  if (r.status !== 200) throw new Error(JSON.stringify(await r.json()));
};
const combatFile = (seconds: number) => JSON.stringify({ format: 'pof.combat/1', weapons: [{ id: 'w1' }], enemies: [{ id: 'e1' }], cells: [{ weapon: 'w1', enemy: 'e1', seconds }] });
/** Every answer without its read instant, and how it was made. */
async function readAll(): Promise<{ says: Record<string, string>; how: Record<string, string> }> {
  const says: Record<string, string> = {}, how: Record<string, string> = {};
  for (const [name, get] of reads) {
    const r = await get(), text = await r.text(), asOf = /"asOf":"([^"]+)"/.exec(text)?.[1];
    says[name] = `${r.status} ${asOf ? text.replaceAll(asOf, 'now') : text}`;
    how[name] = /desc="(\w+)"/.exec(r.headers.get('server-timing') ?? '')?.[1] ?? '';
  }
  return { says, how };
}
/** Another connection's write: nothing kept survives it. */
const voidAll = () => other.prepare("INSERT OR REPLACE INTO test_scratch (key, value) VALUES ('floor-fresh', ?)").run(String(Math.random()));

beforeAll(async () => {
  if (real) { fs.mkdirSync(path.dirname(process.env.POF_DB_PATH!), { recursive: true }); fs.copyFileSync(real, process.env.POF_DB_PATH!); }
  else {
    for (const id of [G, OTHER]) {
      const root = path.join(TMP, 'games', id);
      fs.mkdirSync(root, { recursive: true });
      fs.writeFileSync(path.join(root, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id, title: id, engine: { kind: 'other', name: 'Bevy' } }));
      fs.writeFileSync(path.join(root, 'look.png'), 'x');
      fs.writeFileSync(path.join(root, 'ttk.json'), combatFile(1));
      expect(registerGame(root).ok).toBe(true);
      await write(id, { op: 'setRecords', collection: 'weapons', label: 'Weapons', parts: ['Look'], records: [1, 2, 3].map((n) => ({ id: `w${n}`, name: `Weapon ${n}`, image: 'look.png', data: { damage: n }, parts: { Look: { state: 'done', proof: 'look.png' } } })) });
      await write(id, { op: 'setRecords', collection: 'quests', label: 'Quests', records: [{ id: 'q1', name: 'The well', data: { act: 'act-1' } }, { id: 'q2', name: 'The fog', data: { act: 'act-1', needs: ['q1'] } }] });
      await write(id, { op: 'recordCombat', id: 'ttk', title: 'Time to kill', file: 'ttk.json' });
      await write(id, { op: 'writeDecision', dimension: 'vision.pitch', action: 'propose', proposal: 'A game about fog.' });
      await write(id, { op: 'openProblem', id: 'p1', kind: 'defect', dimension: 'vision.pitch', severity: 'blocked', title: 'The fog is too thick' });
      await write(id, { op: 'recordMetric', id: 'fps', label: 'Frames', kind: 'perf', value: 60 });
      await write(id, { op: 'importAssets', assets: [{ id: 'look', name: 'Look', category: 'picture', path: 'look.png' }] });
      await write(id, { op: 'setProduction', acts: [{ id: 'act-1', label: 'Act 1', beats: [{ label: 'Arrival', state: 'done' }] }], characters: [], inventory: [], metrics: [] });
    }
  }
  const db = getStatusDb();
  db.exec('CREATE TABLE IF NOT EXISTS test_scratch (key TEXT PRIMARY KEY, value TEXT)');
  other = new Database(process.env.POF_DB_PATH!);
  reads = [['plan', () => PLAN(at(G, 'floor'), ctx())], ['directory', () => DIRECTORY(at(G, 'floor/directory'), ctx())], ['pages', () => PAGES(at(G, 'floor/l2'), ctx())], ['lore', () => LORE(at(G, 'floor/lore'), ctx())], ['hall', () => HALL(at(G, 'floor/hall'), ctx())],
    ['story', () => STORY(at(G, 'floor/story'), ctx())], ['combat', () => COMBAT(at(G, 'floor/combat'), ctx())]];
  const plan = (await (await PLAN(at(G, 'floor'), ctx())).json()).data as { areas: { id: string }[] };
  for (const { id: room } of plan.areas) reads.push([`room ${room}`, () => ROOM(at(G, `floor/l1/${room}`), ctx({ room }))]);
  for (const { id } of db.prepare("SELECT id FROM gs_records WHERE game_id = ? AND collection = 'weapons' LIMIT 2").all(G) as { id: string }[]) reads.push([`page ${id}`, () => PAGE(at(G, `floor/l2/pipeline/weapons.${id}`), ctx({ kind: 'pipeline', key: `weapons.${id}` }))]);
  await readAll(); await measuringDone(); await readAll();
}, 120_000);
afterAll(() => { other?.close(); getStatusDb().close(); fs.rmSync(TMP, { recursive: true, force: true }); });

describe('every read of the Floor Plan', () => {
  it('is kept while nothing is written, and through writes to another game', async () => {
    const before = await readAll();
    await write(OTHER, { op: 'recordMetric', id: 'fps', label: 'Frames', kind: 'perf', value: 61 });
    await write(OTHER, { op: 'openProblem', id: 'p2', kind: 'defect', dimension: 'vision.pitch', severity: 'blocked', title: 'Another one' });
    await write(OTHER, { op: 'setRecords', collection: 'weapons', label: 'Weapons', records: [{ id: 'w9', name: 'Weapon 9' }] });
    getStatusDb().prepare("INSERT OR REPLACE INTO test_scratch (key, value) VALUES ('floor-fresh', 'here')").run();
    const after = await readAll();
    expect(after.says).toEqual(before.says);
    expect(Object.entries(after.how).filter(([, how]) => how !== 'kept')).toEqual([]);
  }, 120_000);

  it.skipIf(real)('says what a combat file holds now', async () => {
    const says = async () => { const r = await COMBAT(at(G, 'floor/combat'), ctx()); return [/desc="(\w+)"/.exec(r.headers.get('server-timing') ?? '')?.[1], (await r.text()).includes('7.25')]; };
    expect(await says()).toEqual(['kept', false]);
    fs.writeFileSync(path.join(TMP, 'games', G, 'ttk.json'), combatFile(7.25));
    expect(await says()).toEqual(['built', true]);
  });

  it.skipIf(real)('says what the game\u2019s own checks say now, and asks again when the game has a new commit', async () => {
    const root = path.join(TMP, 'games', G), file = path.join(root, 'build', 'evidence', 'lint.json');
    const git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd: root, encoding: 'utf8' }).trim();
    const commit = () => { git('commit', '-q', '--allow-empty', '-m', 'more'); return git('rev-parse', 'HEAD'); };
    const says = async () => {
      const r = await ROOM(at(G, 'floor/l1/tech'), ctx({ room: 'tech' })), c = (await r.json()).data?.checks?.items[0];
      return [/desc="(\w+)"/.exec(r.headers.get('server-timing') ?? '')?.[1], c?.result, c?.on];
    };
    const lint = (status: string, at: string) => fs.writeFileSync(file, JSON.stringify({ schema: 'pof.evidence/1', kind: 'lint', gameId: G, commit: at, builtAt: '2026-12-18T09:00:00.000Z', engine: { kind: 'other' }, status, summary: status, counts: { passed: 1, failed: 0, skipped: 0 } }));
    expect((await says()).slice(1)).toEqual([undefined, undefined]);
    git('init', '-q');
    const first = commit();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    lint('pass', first);
    expect(await says()).toEqual(['built', 'passed', 'now']);
    expect(await says()).toEqual(['kept', 'passed', 'now']);
    const second = commit();
    expect(await says()).toEqual(['built', 'passed', 'older']);
    lint('fail', second);
    expect(await says()).toEqual(['built', 'failed', 'now']);
    git('checkout', '-q', '--detach', first);
    expect(await says()).toEqual(['built', 'failed', 'elsewhere']);
  });

  it('says after a change to a row of any table what a page built from nothing says', async () => {
    const db = getStatusDb(), moved: string[] = [];
    const tables = (db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name LIKE 'gs\\_%' ESCAPE '\\'").pluck().all() as string[]).filter((t) => t !== 'gs_history');
    const compare = async (what: string) => {
      const served = (await readAll()).says;
      voidAll();
      const built = await readAll();
      for (const name of Object.keys(served)) if (served[name] !== built.says[name]) throw new Error(`${name} is old after ${what}`);
      expect(built.how.plan).toBe('built');
      return JSON.stringify(served);
    };
    let last = await compare('nothing');
    for (const table of tables) {
      const columnsOfTable = db.pragma(`table_info(${table})`) as { name: string; pk: number }[];
      if (!columnsOfTable.some(({ name }) => name === 'game_id')) continue;
      const row = db.prepare(`SELECT * FROM ${table} WHERE game_id = ? LIMIT 1`).get(G) as Record<string, unknown> | undefined;
      if (!row) continue;
      const id = columnsOfTable.filter((c) => c.pk).map((c) => c.name), where = id.map((c) => `${c} = @${c}`).join(' AND '), columns = Object.keys(row);
      db.prepare(`DELETE FROM ${table} WHERE ${where}`).run(Object.fromEntries(id.map((c) => [c, row[c]])));
      const now = await compare(`a row of ${table} went`);
      if (now !== last) moved.push(table);
      db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((c) => `@${c}`).join(', ')})`).run(row);
      last = await compare(`a row of ${table} came`);
    }
    // The comparison means something: these rows are on the pages.
    expect(moved).toEqual(expect.arrayContaining(['gs_records', 'gs_decisions', 'gs_problems', 'gs_production', ...(real ? [] : ['gs_combat'])]));
  }, 900_000);
});
