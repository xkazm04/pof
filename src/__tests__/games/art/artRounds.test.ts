import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getGame } from '@/lib/games/registry';
import { readArtBoard, readArtRound, resolveArtMedia } from '@/lib/games/art/readArtRounds';
import { PNG } from '@/__tests__/games/nights/nightsFixture';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const gtai = getGame('gtai');
let root: string;
let deps: { env: Record<string, string> };

const put = (rel: string, body: string | Buffer, mtime?: Date) => {
  const f = path.join(root, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, body);
  if (mtime) fs.utimesSync(f, mtime, mtime);
};

beforeEach(() => {
  root = makeTempDir('pof-art-');
  deps = { env: { POF_GAME_ART_GTAI: root } };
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
  it('lists rounds with pictures, their titles and counts; names the problems', () => {
    const b = readArtBoard(gtai, deps);
    expect(b).toMatchObject({ gameId: 'gtai', configured: true });
    expect(b.rounds).toEqual([
      { round: 'plain', title: 'Plain round', images: 1 },
      { round: 'targets-x', title: 'Targets X', images: 2 },
      { round: 'broken', images: 1 },
    ]);
    expect(b.problems).toEqual(expect.arrayContaining([
      expect.stringContaining('broken: verdicts.json is not a JSON array'),
      expect.stringContaining('bad name: the folder name'),
    ]));
  });

  it('puts dated names first by their day, then the others by their newest picture', () => {
    put('t-2026-01-05/a.jpg', PNG, new Date('2026-12-20T00:00:00Z'));
    put('t-2026-03-01-bosses/a.jpg', PNG, new Date('2025-01-01T00:00:00Z'));
    put('t-2026-13-40/a.jpg', PNG, new Date('2026-09-01T00:00:00Z'));
    const b = readArtBoard(gtai, deps);
    expect(b.rounds.map((r) => r.round)).toEqual(['t-2026-03-01-bosses', 't-2026-01-05', 'plain', 'targets-x', 'broken', 't-2026-13-40']);
    expect(b.rounds.map((r) => r.date)).toEqual(['2026-03-01', '2026-01-05', undefined, undefined, undefined, undefined]);
  });

  it('a game without art, or a root not on disk, is configured:false with the reason', () => {
    expect(readArtBoard(getGame('pof'), deps)).toMatchObject({ configured: false, reason: expect.stringContaining('declares no art rounds') });
    expect(readArtBoard(gtai, { env: { POF_GAME_ART_GTAI: path.join(root, 'gone') } })).toMatchObject({ configured: false, reason: expect.stringContaining('not on disk') });
  });
});

describe('readArtRound', () => {
  it('passes on the recorded word, an older or unknown one too, and counts answers about pictures that are gone', () => {
    put('words/a.jpg', PNG); put('words/b.jpg', PNG); put('words/c.jpg', PNG);
    put('words/verdicts.json', JSON.stringify([
      { id: 'words__a', verdict: 'iterate', comment: ' again ' }, { id: 'words__b', verdict: 'maybe' },
      { id: 'words__gone', verdict: 'keep' }, { round: 'r9', image: 'lost', verdict: 'drop' }, 'not an entry',
      { image: 'a', verdict: 'drop' },
    ]));
    const r = readArtRound(gtai, 'words', deps)!;
    expect(r.images.map((i) => [i.image, i.verdict, i.comment])).toEqual([['a', 'iterate', 'again'], ['b', 'maybe', undefined], ['c', undefined, undefined]]);
    expect(r.unmatched).toBe(2);
    expect(r.problems).toEqual(['1 lines of verdicts.json are not answers', '1 more recorded answers are about a picture that already shows another one']);
  });

  it('a record that can not be read leaves the count out, never 0', () => {
    const r = readArtRound(gtai, 'broken', deps)!;
    expect(r.unmatched).toBeUndefined();
    expect(r.problems).toEqual(['verdicts.json is not a JSON array']);
  });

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
