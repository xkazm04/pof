import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getGame } from '@/lib/games/registry';
import { readArtBoard, readArtRound, resolveArtMedia } from '@/lib/games/art/readArtRounds';
import { writeArtVerdicts } from '@/lib/games/art/writeArtVerdicts';
import { PNG } from '@/__tests__/games/nights/nightsFixture';

const NOW = new Date('2026-12-13T08:00:00.000Z');
const gtai = getGame('gtai');
let root: string;
let deps: { env: Record<string, string>; now: () => Date };

const put = (rel: string, body: string | Buffer, mtime?: Date) => {
  const f = path.join(root, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, body);
  if (mtime) fs.utimesSync(f, mtime, mtime);
};
const verdictsOf = (round: string) => JSON.parse(fs.readFileSync(path.join(root, round, 'verdicts.json'), 'utf8'));

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'pof-art-'));
  deps = { env: { POF_GAME_ART_GTAI: root }, now: () => NOW };
  // The older pages' shape: `img/r1_a1_keep.jpg` <-> { id: 'r1__a1_keep', round: 'r1', image: 'a1_keep' }.
  put('targets-x/TARGETS.md', 'intro\n# Targets X\n## more');
  put('targets-x/img/r1_a1_keep.jpg', PNG, new Date('2026-11-04T10:00:00Z'));
  put('targets-x/img/ghost_one.png', PNG, new Date('2026-11-04T11:00:00Z'));
  put('targets-x/verdicts.json', JSON.stringify([
    { id: 'r1__a1_keep', round: 'r1', track: 'art-direction', image: 'a1_keep', verdict: 'keep', comment: '', extra: 7 },
    { id: 'r1__a2_gone', round: 'r1', track: 'art-direction', image: 'a2_gone', verdict: 'drop', comment: 'too dark' },
  ], null, 1));
  put('plain/README.md', '# Plain round\n');
  put('plain/index.html', '<html></html>');
  put('plain/shot-1.jpg', PNG, new Date('2026-12-01T10:00:00Z'));
  put('broken/x.jpg', PNG, new Date('2026-10-01T10:00:00Z'));
  put('broken/verdicts.json', '{}');
  put('_prompts/p.png', PNG);
  put('notes/readme.md', '# nothing to judge');
  put('bad name/a.png', PNG);
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('readArtBoard', () => {
  it('lists rounds with images, newest first, with title and judged counts; names the problems', () => {
    const b = readArtBoard(gtai, deps);
    expect(b).toMatchObject({ gameId: 'gtai', configured: true, readAt: NOW.toISOString() });
    expect(b.rounds.map((r) => r.round)).toEqual(['plain', 'targets-x', 'broken']);
    expect(b.rounds[0]).toEqual({ round: 'plain', title: 'Plain round', images: 1, judged: 0, at: '2026-12-01T10:00:00.000Z' });
    expect(b.rounds[1]).toMatchObject({ round: 'targets-x', title: 'Targets X', images: 2, judged: 1, at: '2026-11-04T11:00:00.000Z' });
    expect(b.problems).toEqual(expect.arrayContaining([
      expect.stringContaining('broken: verdicts.json is not a JSON array'),
      expect.stringContaining('bad name: the folder name'),
    ]));
  });

  it('a game without art, or a root not on disk, is configured:false with the reason', () => {
    expect(readArtBoard(getGame('pof'), deps)).toMatchObject({ configured: false, reason: expect.stringContaining('declares no art rounds') });
    expect(readArtBoard(gtai, { env: { POF_GAME_ART_GTAI: path.join(root, 'gone') } })).toMatchObject({ configured: false, reason: expect.stringContaining('not on disk') });
  });
});

describe('readArtRound', () => {
  it('matches the older pages\' sub-round ids and mints <round>__<base> for an image with no entry', () => {
    const r = readArtRound(gtai, 'targets-x', deps);
    expect(r?.images).toEqual([
      { id: 'targets-x__ghost_one', image: 'ghost_one', url: '/api/games/gtai/art/media?round=targets-x&image=ghost_one' },
      { id: 'r1__a1_keep', image: 'r1_a1_keep', url: '/api/games/gtai/art/media?round=targets-x&image=r1_a1_keep', track: 'art-direction', verdict: 'keep' },
    ]);
    expect(r?.title).toBe('Targets X');
  });

  it('refuses bad round names and unknown rounds', () => {
    expect(readArtRound(gtai, '..', deps)).toBeNull();
    expect(readArtRound(gtai, 'a/b', deps)).toBeNull();
    expect(readArtRound(gtai, 'notes', deps)).toBeNull();
    expect(readArtRound(gtai, 'nope', deps)).toBeNull();
  });

  it('the media door serves only an image the round holds', () => {
    expect(resolveArtMedia(gtai, 'targets-x', 'r1_a1_keep', deps)).toEqual({ ok: true, file: path.join(root, 'targets-x', 'img', 'r1_a1_keep.jpg'), mime: 'image/jpeg' });
    expect(resolveArtMedia(gtai, 'targets-x', '../plain/shot-1', deps)).toMatchObject({ ok: false, status: 400 });
    expect(resolveArtMedia(gtai, '..', 'x', deps)).toMatchObject({ ok: false, status: 400 });
    expect(resolveArtMedia(gtai, 'targets-x', 'verdicts', deps)).toMatchObject({ ok: false, status: 404 });
  });
});

describe('writeArtVerdicts', () => {
  it('updates matched entries in place keeping unknown fields, adds new ones, leaves others untouched', async () => {
    const r = await writeArtVerdicts(gtai, 'targets-x', [
      { id: 'r1__a1_keep', verdict: 'drop', comment: ' changed my mind ' },
      { id: 'targets-x__ghost_one', verdict: 'keep' },
    ], NOW, deps);
    expect(r.ok).toBe(true);
    expect(verdictsOf('targets-x')).toEqual([
      { id: 'r1__a1_keep', round: 'r1', track: 'art-direction', image: 'a1_keep', verdict: 'drop', comment: 'changed my mind', extra: 7 },
      { id: 'r1__a2_gone', round: 'r1', track: 'art-direction', image: 'a2_gone', verdict: 'drop', comment: 'too dark' },
      { id: 'targets-x__ghost_one', round: 'targets-x', image: 'ghost_one', verdict: 'keep', comment: '' },
    ]);
    expect(r.ok && r.round.images.map((i) => `${i.id}=${i.verdict}`)).toEqual(['targets-x__ghost_one=keep', 'r1__a1_keep=drop']);
    const history = fs.readFileSync(path.join(root, 'targets-x', 'verdicts.history.jsonl'), 'utf8').trim().split('\n');
    expect(history).toHaveLength(1);
    expect(JSON.parse(history[0]).was).toMatchObject({ id: 'r1__a1_keep', verdict: 'keep' });
  });

  it('creates verdicts.json for a round that had none', async () => {
    const r = await writeArtVerdicts(gtai, 'plain', [{ id: 'plain__shot-1', verdict: 'keep', comment: 'yes' }], NOW, deps);
    expect(r.ok).toBe(true);
    expect(verdictsOf('plain')).toEqual([{ id: 'plain__shot-1', round: 'plain', image: 'shot-1', verdict: 'keep', comment: 'yes' }]);
    expect(readArtBoard(gtai, deps).rounds.find((x) => x.round === 'plain')?.judged).toBe(1);
  });

  it('refuses a bad batch whole, and never overwrites an unusable verdicts.json', async () => {
    const before = fs.readFileSync(path.join(root, 'targets-x', 'verdicts.json'), 'utf8');
    const refuse = async (round: string, v: unknown, status: number) =>
      expect(await writeArtVerdicts(gtai, round, v, NOW, deps)).toMatchObject({ ok: false, status });
    await refuse('targets-x', [], 400);
    await refuse('targets-x', [{ id: 'r1__a2_gone', verdict: 'keep' }], 400); // an entry whose image is not in the round
    await refuse('targets-x', [{ id: 'r1__a1_keep', verdict: 'maybe' }], 400);
    await refuse('targets-x', [{ id: 'r1__a1_keep', verdict: 'keep', comment: 'x'.repeat(2001) }], 400);
    await refuse('targets-x', [{ id: 'r1__a1_keep', verdict: 'keep' }, { id: 'r1__a1_keep', verdict: 'drop' }], 400);
    await refuse('../targets-x', [{ id: 'r1__a1_keep', verdict: 'keep' }], 400);
    await refuse('nope', [{ id: 'x', verdict: 'keep' }], 404);
    await refuse('broken', [{ id: 'broken__x', verdict: 'keep' }], 409);
    expect(fs.readFileSync(path.join(root, 'targets-x', 'verdicts.json'), 'utf8')).toBe(before);
    expect(fs.readFileSync(path.join(root, 'broken', 'verdicts.json'), 'utf8')).toBe('{}');
  });
});
