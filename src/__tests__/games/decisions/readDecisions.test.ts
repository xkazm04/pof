import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MAX_MEDIA_BYTES, MAX_TEXT_BYTES, readDecisionsBoard, resolveMedia } from '@/lib/games/decisions/readDecisions';
import { decisionsRootFor } from '@/lib/games/decisions/decisionsConfig';
import { makeDecisionsFixture, type Fixture } from './decisionsFixture';

let fx: Fixture;
afterEach(() => fx?.cleanup());
const API = '/api/games/gtai/decisions';

describe('readDecisionsBoard', () => {
  it('lists open asks newest first, marks defaults, and reports media it cannot serve', () => {
    fx = makeDecisionsFixture();
    const b = readDecisionsBoard(fx.root, 'gtai', API);
    expect(b.open.map((d) => d.id)).toEqual(['gunplay-2', 'arena-1']);
    const arena = b.open[1];
    expect(arena.default).toBe('pistol');
    expect(b.open[0].default).toBeUndefined();
    const pistol = arena.options[0].media;
    expect(pistol.map((m) => m.kind)).toEqual(['image', 'video']);
    expect(pistol[0].url).toBe(`${API}/media?ask=arena-1&opt=pistol&n=0`);
    const shotgun = arena.options[1].media;
    expect(shotgun[0]).toMatchObject({ name: 'missing.png', unservable: 'file not found' });
    expect(shotgun[1]).toMatchObject({ unservable: 'unsupported file type' });
    expect(shotgun[1].url).toBeUndefined();
    expect(b.problems).toEqual([{ file: 'broken-3.json', reason: expect.stringContaining('id is missing') }]);
  });

  it('moves an answered ask below, with its answer', () => {
    fx = makeDecisionsFixture({ answers: JSON.stringify({ answers: [{ id: 'arena-1', choice: 'shotgun', note: 'go', at: '2026-11-03T19:30:00Z' }] }) });
    const b = readDecisionsBoard(fx.root, 'gtai', API);
    expect(b.open.map((d) => d.id)).toEqual(['gunplay-2']);
    expect(b.answered[0]).toMatchObject({ id: 'arena-1', answer: { choice: 'shotgun', note: 'go' } });
  });

  it('says so when answers.json is unusable', () => {
    fx = makeDecisionsFixture({ answers: '{ nope' });
    const b = readDecisionsBoard(fx.root, 'gtai', API);
    expect(b.problems.some((p) => p.file === 'answers.json')).toBe(true);
  });

  it('an empty / missing folder is an empty board, not an error', () => {
    fx = makeDecisionsFixture({ answers: null });
    fs.rmSync(path.join(fx.root, 'asks'), { recursive: true });
    const b = readDecisionsBoard(fx.root, 'gtai', API);
    expect(b.open).toEqual([]);
    expect(b.answered).toEqual([]);
  });
});

describe('an asks folder that can not be listed', () => {
  it('is a named problem, not an empty board', () => {
    fx = makeDecisionsFixture();
    fs.rmSync(path.join(fx.root, 'asks'), { recursive: true });
    fs.writeFileSync(path.join(fx.root, 'asks'), 'a file where the folder should be');
    expect(readDecisionsBoard(fx.root, 'gtai', API).problems).toEqual([{ file: 'asks', reason: expect.stringContaining('can not be listed') }]);
  });
});

describe('resolveMedia (the media door)', () => {
  it('serves only a path an ask lists, by option key and index', () => {
    fx = makeDecisionsFixture();
    expect(resolveMedia(fx.root, 'arena-1', 'pistol', 0)).toMatchObject({ ok: true, mime: 'image/png' });
    expect(resolveMedia(fx.root, 'arena-1', 'pistol', 1)).toMatchObject({ ok: true, mime: 'video/mp4' });
  });
  it('lists a clip beyond the size cap as unservable and the door refuses it', () => {
    fx = makeDecisionsFixture();
    const big = path.join(fx.media, 'big.mp4');
    fs.writeFileSync(big, '');
    fs.truncateSync(big, MAX_MEDIA_BYTES + 1);
    const ask = JSON.parse(fs.readFileSync(path.join(fx.root, 'asks', 'gunplay-2.json'), 'utf8'));
    ask.options[0].frames = [big];
    fs.writeFileSync(path.join(fx.root, 'asks', 'gunplay-2.json'), JSON.stringify(ask));
    const m = readDecisionsBoard(fx.root, 'gtai', API).open[0].options[0].media[0];
    expect(m).toMatchObject({ unservable: expect.stringContaining('larger than') });
    expect(resolveMedia(fx.root, 'gunplay-2', 'low', 0)).toMatchObject({ ok: false, status: 404 });
  });
  it('serves a listed .md table as plain text, capped far below a clip', () => {
    fx = makeDecisionsFixture();
    const md = path.join(fx.media, 'ttk.md');
    fs.writeFileSync(md, '| weapon | 5 m |\n|---|---|\n| pistol | 0.08 |\n');
    const ask = JSON.parse(fs.readFileSync(path.join(fx.root, 'asks', 'gunplay-2.json'), 'utf8'));
    ask.options[0].frames = [md];
    fs.writeFileSync(path.join(fx.root, 'asks', 'gunplay-2.json'), JSON.stringify(ask));
    expect(readDecisionsBoard(fx.root, 'gtai', API).open[0].options[0].media[0]).toMatchObject({ kind: 'text', name: 'ttk.md', url: `${API}/media?ask=gunplay-2&opt=low&n=0` });
    expect(resolveMedia(fx.root, 'gunplay-2', 'low', 0)).toMatchObject({ ok: true, mime: 'text/plain; charset=utf-8' });
    fs.writeFileSync(md, Buffer.alloc(MAX_TEXT_BYTES + 1, 65));
    expect(resolveMedia(fx.root, 'gunplay-2', 'low', 0)).toMatchObject({ ok: false, status: 404, reason: expect.stringContaining('larger than') });
  });
  it('refuses a listed non-media file, a missing file, an unknown ask/option/index and a bad id', () => {
    fx = makeDecisionsFixture();
    expect(resolveMedia(fx.root, 'arena-1', 'shotgun', 1)).toMatchObject({ ok: false, status: 404, reason: 'unsupported file type' });
    expect(resolveMedia(fx.root, 'arena-1', 'shotgun', 0)).toMatchObject({ ok: false, status: 404 });
    expect(resolveMedia(fx.root, 'arena-1', 'nope', 0)).toMatchObject({ ok: false, status: 404 });
    expect(resolveMedia(fx.root, 'arena-1', 'pistol', 9)).toMatchObject({ ok: false, status: 404 });
    expect(resolveMedia(fx.root, '../asks/arena-1', 'pistol', 0)).toMatchObject({ ok: false, status: 400 });
    expect(resolveMedia(fx.root, 'arena-1', 'pistol', -1)).toMatchObject({ ok: false, status: 400 });
  });
});

describe('decisionsRootFor', () => {
  it('reads the manifest and lets the env override', () => {
    expect(decisionsRootFor('gtai', { env: {}, repoRoot: path.resolve('/r/pof') })).toBe(path.resolve('/r/gtai-masters/decisions'));
    expect(decisionsRootFor('gtai', { env: { POF_GAME_DECISIONS_GTAI: '/x/d' }, repoRoot: '/r/pof' })).toBe(path.resolve('/x/d'));
    expect(decisionsRootFor('pof', { env: {} })).toBeNull();
  });
});
