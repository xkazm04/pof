/**
 * A kept page may be reused only while nothing it read has changed. Lists of files are read once too, so each says what
 * it depends on: a sound added to the game, a picture kept by Poof, a constant edited in the code.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { optionFiles } from '@/lib/decision-studio/optionFiles';
import { dependOnNow, tracked, unchanged } from '@/lib/floor/read/deps';
import { keptFiles } from '@/lib/floor/read/l2/assetPictures';
import { storedTakes } from '@/lib/floor/read/l2/audioCatalog';
import { codeSounds } from '@/lib/floor/read/l2/audioSources';
import { findConstant } from '@/lib/floor/read/l2/cityGrid';
import { graphicsPages } from '@/lib/floor/read/l2/graphics';
import { buildStory } from '@/lib/floor/read/l2/graph/story';
import { dependOnBranches, filesNaming, projectFiles } from '@/lib/floor/read/l2/projectFiles';
import type { FloorGame } from '@/lib/floor/read/game';
import { measuringDone } from '@/lib/floor/read/measuring';
import type { StoredRecord } from '@/lib/records/types';

let base: string;
const write = (rel: string, text = 'x'): string => {
  const abs = path.join(base, rel);
  mkdirSync(path.dirname(abs), { recursive: true });
  writeFileSync(abs, text);
  return abs;
};
const git = (...a: string[]) => execFileSync('git', ['-C', base, ...a], { stdio: 'ignore' });
beforeEach(() => { base = mkdtempSync(path.join(tmpdir(), 'floor-fresh-')); });
afterEach(() => { vi.unstubAllEnvs(); rmSync(base, { recursive: true, force: true }); });

describe('the list of a game\'s own files', () => {
  it('has a file as soon as the project does, and says so to the page that used it', () => {
    write('audio/a.ogg');
    git('init', '-q'); git('add', '.');
    const first = tracked(() => projectFiles(base, ['*.ogg']));
    expect(first.value).toEqual(['audio/a.ogg']);
    expect(unchanged(first.deps)).toBe(true);
    write('audio/b.ogg');
    git('add', '.');
    expect(projectFiles(base, ['*.ogg'])).toEqual(['audio/a.ogg', 'audio/b.ogg']);
    expect(unchanged(first.deps)).toBe(false);
  });

  it('covers the search for a name, from a folder inside the project too', async () => {
    const found = async (root: string) => {
      filesNaming('fresh-one', root, ['boom_x']);
      await measuringDone();
      const now = filesNaming('fresh-one', root, ['boom_x']);
      return now?.state === 'known' ? now.value.get('boom_x') : undefined;
    };
    write('game/a.gd', 'play("boom_x")');
    git('init', '-q'); git('add', '.');
    const root = path.join(base, 'game');
    expect(await found(root)).toEqual(['a.gd']);
    const first = tracked(() => filesNaming('fresh-one', root, ['boom_x']));
    write('game/b.gd', 'play("boom_x")');
    git('add', '.');
    expect(await found(root)).toEqual(['a.gd', 'b.gd']);
    expect(unchanged(first.deps)).toBe(false);
  });

  it('says when another branch is checked out', () => {
    write('a.txt'); git('init', '-q', '-b', 'main'); git('add', '.'); git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'one');
    const first = tracked(() => dependOnBranches(base));
    expect(unchanged(first.deps)).toBe(true);
    git('switch', '-qc', 'other');
    expect(unchanged(first.deps)).toBe(false);
  });

  it('is not known for a folder that is no project', () => {
    write('audio/a.ogg');
    expect(projectFiles(path.join(base, 'audio'), ['*.ogg'])).toBeUndefined();
  });
});

describe('the files Poof keeps for a game', () => {
  it('are listed again when one is added in any folder', () => {
    vi.stubEnv('POF_DB_PATH', path.join(base, 'pof.db'));
    write('games/fresh-one/media/a.png');
    const first = tracked(() => keptFiles('fresh-one'));
    expect(first.value).toEqual(['media/a.png']);
    write('games/fresh-one/media/b.png');
    utimesSync(path.join(base, 'games/fresh-one/media'), new Date(), new Date(Date.now() + 5000));
    expect(keptFiles('fresh-one')).toEqual(['media/a.png', 'media/b.png']);
    expect(unchanged(first.deps)).toBe(false);
  });
});

describe('a constant of the game\'s code', () => {
  it('is read again when its file changes', () => {
    const file = write('core/constants.gd', 'const CHUNK_M: int = 32');
    const first = tracked(() => findConstant(base, 'CHUNK_M'));
    expect(first.value?.value).toBe(32);
    writeFileSync(file, 'const CHUNK_M: int = 640');
    expect(findConstant(base, 'CHUNK_M')?.value).toBe(640);
    expect(unchanged(first.deps)).toBe(false);
  });
});

describe('the campaign on a story page', () => {
  it('is read again when a quest is edited', () => {
    vi.stubEnv('POF_GAMES_ROOT', base);
    const rel = 'games/gtai/quests/collect-call/quest.json';
    const text = readFileSync(path.resolve(rel), 'utf8');
    const file = write(rel, text);
    const first = tracked(() => buildStory({ id: 'gtai' } as FloorGame, { id: 'arc', name: 'Arc' } as StoredRecord));
    expect(first.value.graph?.nodes.length).toBeGreaterThan(0);
    expect(unchanged(first.deps)).toBe(true);
    writeFileSync(file, text.replace('"title"', ' "title"'));
    expect(unchanged(first.deps)).toBe(false);
  });
});

describe('the look on the graphics page', () => {
  it('is read again when the game brings its first theme file', () => {
    const db = new Database(':memory:');
    try {
      const game = { id: 'fresh-one', root: base, db, dataIds: ['fresh-one'] } as unknown as FloorGame;
      const first = tracked(() => graphicsPages({ game } as Parameters<typeof graphicsPages>[0]));
      expect(unchanged(first.deps)).toBe(true);
      write('pof.theme.json', '{}');
      expect(unchanged(first.deps)).toBe(false);
    } finally { db.close(); }
  });
});

describe('the files a sound page reads by itself', () => {
  it('are reported: the code that makes a sound, and a take in the sound store', () => {
    write('src/boom.ts', '/** A dull thud. */\nexport function boom() {}');
    git('init', '-q'); git('add', '.');
    const code = tracked(() => codeSounds({ root: base } as FloorGame, ['src/boom.ts']));
    expect(code.value[0]?.makes).toEqual([{ name: 'boom', note: 'A dull thud.' }]);
    write('src/boom.ts', '/** A sharp crack, then a long echo. */\nexport function boom() {}');
    expect(unchanged(code.deps)).toBe(false);

    const take = tracked(() => storedTakes('fresh-one', { relPath: 'late.wav' }, base));
    expect(take.value).toEqual([]);
    write('late.wav');
    expect(unchanged(take.deps)).toBe(false);
  });
});

describe('what the Hall looks at', () => {
  it('is an option\'s files: one that arrives later is shown', () => {
    const files = () => optionFiles({ gameId: 'fog', explorationId: 'e', roundId: 'r', kind: 'image', root: base }, ['a.png']);
    const first = tracked(files);
    expect(first.value.shown).toEqual([]);
    write('e/r/a.png');
    expect(unchanged(first.deps)).toBe(false);
    expect(files().shown).toHaveLength(1);
  });

  it('is never kept while a council works: the read is what settles a dead one', () => {
    expect(unchanged(tracked(() => dependOnNow('council')).deps)).toBe(false);
  });
});
