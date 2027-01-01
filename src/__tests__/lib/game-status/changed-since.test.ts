/** What a check or an asset named is remembered, and a change since is said, apart from the verdict. */
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import { parseStatusSnapshot } from '@pof-std/contracts';
import { tracked, unchanged } from '@/lib/floor/read/deps';
import { contentSince, HASH_MAX_BYTES, printOf, type Stored } from '@/lib/floor/read/fingerprint';
import { floorGame } from '@/lib/floor/read/game';
import { assetFilesCollection } from '@/lib/floor/read/l1/ownRecords';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { importAssets, writeDecision } from '@/lib/game-status/writes';
import { checkFile, commitIn } from '@/__tests__/helpers/keptReport';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const G = 'gtai';
const DIM = 'look.art';
const NOW = new Date('2026-12-21T12:00:00.000Z');
const THEN = new Date('2026-12-01T00:00:00.000Z');
let db: Database.Database, dir: string, report: string, head: string;
/** A check file that counted `passed` things: of one length for every digit. Until 2027-01-01 `{"ok":1}` was enough to prove here. */
const counted = (passed: number) => checkFile(G, head, { counts: { passed, failed: 0, skipped: 0 } });
const places = () => ({ gameRoot: dir, pofDir: path.join(dir, 'pof') });
const opts = () => ({ db, now: NOW, places: places() });

beforeAll(() => {
  dir = makeTempDir('pof-test-print-');
  report = path.join(dir, 'report.json');
  head = commitIn(dir);
});
afterAll(() => { if (fs.existsSync(report)) fs.unlinkSync(report); });
beforeEach(() => {
  db = new Database(':memory:');
  ensureStatusTables(db);
  put(counted(1), THEN);
  expect(writeDecision(G, { dimension: DIM, action: 'confirm', value: 'Riso' }, opts()).ok).toBe(true);
});
afterEach(() => { db.close(); });

const put = (text: string, at = NOW) => { fs.writeFileSync(report, text); fs.utimesSync(report, at, at); };
const prove = () => {
  const r = writeDecision(G, { dimension: DIM, action: 'evidence', evidence: { name: 'Style', passed: true, runRef: 'report.json' } }, opts());
  if (!r.ok) throw new Error(r.error);
};
const view = () => {
  const s = buildSnapshot(G, NOW, { db, places: places() })!;
  expect(parseStatusSnapshot(s).ok).toBe(true);
  return s.dimensions[DIM];
};

it('stores what the file was, and reads it as unchanged', () => {
  prove();
  expect(db.prepare('SELECT file_path, file_size, file_hash, file_commit FROM gs_evidence').get()).toMatchObject({ file_path: 'report.json', file_size: counted(1).length, file_hash: expect.stringMatching(/^[0-9a-f]{64}$/), file_commit: head });
  expect(view()).toMatchObject({ state: 'evidenced', provenance: { evidence: { passed: true, content: { state: 'unchanged' } } } });
});

it('a new date with the same content is unchanged; other content is changed, and the pass no longer proves', () => {
  prove();
  put(counted(1));
  expect(view().state).toBe('evidenced');
  put(counted(2), new Date('2026-12-10T00:00:00.000Z'));
  const d = view();
  // The verdict stands as it was; the content is the second answer.
  expect(d.provenance?.evidence).toMatchObject({ passed: true, content: { state: 'changed' } });
  expect(d.state).toBe('confirmed');
  expect(d.unproven?.[0]).toMatch(/^The check "Style": report\.json changed since it was checked: checked on 21 Dec 2026, file changed on 10 Dec 2026\.$/);
});

it('checking it again under the same name proves the current file', () => {
  prove();
  put(counted(3));
  prove();
  expect(view().state).toBe('evidenced');
});

it('a file that is gone says so, and a cached page notices a change', () => {
  prove();
  const first = tracked(view);
  fs.unlinkSync(report);
  expect(unchanged(first.deps)).toBe(false);
  expect(view()).toMatchObject({ state: 'confirmed', provenance: { evidence: { content: { state: 'missing' } } } });
});

it('a row from before prints were kept reads not known, never unchanged, and still counts', () => {
  db.prepare("INSERT INTO gs_evidence (game_id, dimension, name, run_ref, checked, passed, at) VALUES (?, ?, 'Style', 'report.json', NULL, 1, ?)").run(G, DIM, NOW.toISOString());
  db.prepare("UPDATE gs_decisions SET state = 'evidenced' WHERE dimension = ?").run(DIM);
  expect(view()).toMatchObject({ state: 'evidenced', provenance: { evidence: { content: { state: 'not-known' } } } });
});

it('a file over the limit is never hashed, and says it is too large to compare', () => {
  const abs = report, stored: Stored = { path: 'report.json', home: 'game', size: HASH_MAX_BYTES + 1, mtime: 1, hash: null, at: null };
  fs.truncateSync(abs, HASH_MAX_BYTES + 1);
  expect(printOf(abs, { left: Infinity })?.hash).toBeNull();
  expect(contentSince(G, stored, places(), { left: Infinity }, 'checked').state).toBe('too-large');
  fs.truncateSync(abs, 8);
});

it('a read over its hashing budget says not known yet and is not kept', () => {
  const stored: Stored = { path: 'report.json', home: 'game', size: 8, mtime: 1, hash: 'ab', at: null };
  put('{"ok":9}', new Date('2026-12-11T00:00:00.000Z'));
  const read = tracked(() => contentSince(G, stored, places(), { left: 0 }, 'checked'));
  expect(read.value.state).toBe('not-known');
  expect(unchanged(read.deps)).toBe(false);
});

it('a changed asset is a mark in its room, never a fault; a re-import takes the new content', () => {
  const list = [{ id: 'report.json', name: 'Report' }];
  const row = () => {
    const g = floorGame(G, { db, now: NOW, root: dir, snapshot: null });
    if (!g.ok) throw new Error('no game');
    return assetFilesCollection(g.data, undefined)!.rows[0];
  };
  expect(importAssets(G, list, opts())).toMatchObject({ ok: true, data: { added: 1 } });
  expect(row()).toMatchObject({ sinceImport: 'Unchanged' });
  expect(importAssets(G, list, opts())).toMatchObject({ ok: true, data: { unchanged: 1, updated: 0 } });
  // Its own date: a hash is kept by path, size and time, and earlier tests wrote this path at the others.
  put('{"ok":3}', new Date('2026-12-12T00:00:00.000Z'));
  expect(row()).toMatchObject({ sinceImport: 'Changed', coverage: { file: 'done' }, detail: { file: expect.stringContaining('changed since it was imported') } });
  expect(importAssets(G, list, opts())).toMatchObject({ ok: true, data: { updated: 1 } });
  expect(row()).toMatchObject({ sinceImport: 'Unchanged' });
});
