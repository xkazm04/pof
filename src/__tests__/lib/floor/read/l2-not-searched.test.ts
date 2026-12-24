/**
 * "Could not look" is never "missing": a folder that could not be searched answers unknown with its reason, a search
 * that found nothing says which formats it never read, a Unity file is found by its id, and a game without combat
 * tables is told nothing about them.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FloorL2Schema } from '@/lib/floor/types';
import { buildL2Page } from '@/lib/floor/read/l2';
import type { FloorGame } from '@/lib/floor/read/game';
import type { AssetItem } from '@/lib/floor/model/l2/asset';
import type { AudioItem } from '@/lib/floor/model/l2/audio';
import { filesUsing } from '@/lib/floor/read/l2/assetUses';
import { soundGaps } from '@/lib/floor/read/l2/audioSources';
import { notSearchable } from '@/lib/floor/read/l2/projectFiles';
import { countVoices, voiceProgress } from '@/lib/floor/read/l2/questVoice';
import { measuringDone } from '@/lib/floor/read/measuring';
import { cueState, silence } from '@/components/floor/l2/audio/words';
import { noUse } from '@/components/floor/l2/asset/words';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { setProduction } from '@/lib/game-status/productionWrites';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const G = 'lanternfall-unsearched';
const T0 = new Date('2026-12-21T10:00:00.000Z');
const GUID = '0123456789abcdef0123456789abcdef';
let db: Database.Database;
let root: string;
beforeEach(() => { db = new Database(':memory:'); root = makeTempDir('pof-unsearched-'); });
afterEach(() => { vi.unstubAllEnvs(); db.close(); fs.rmSync(root, { recursive: true, force: true }); });

function put(rel: string, body: Buffer | string = 'x'): void {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), body);
}
function track(): void {
  for (const a of [['init', '-q'], ['add', '-f', '.']]) execFileSync('git', ['-C', root, ...a], { stdio: 'ignore' });
}
const game = (): FloorGame => ({ id: G, def: { id: G, title: 'Lanternfall', engine: { kind: 'web', root } }, root, snapshot: buildSnapshot(G, T0, { db }), db, now: T0, dataIds: [G] });
function seed(): void {
  const r = setProduction(G, {
    acts: [], characters: [],
    inventory: [
      { id: 'snd', label: 'Sounds', room: 'sound', kind: 'sfx', items: [{ name: 'Bells', state: 'done', note: 'bell x3 files' }] },
      { id: 'guns', label: 'Weapons', room: 'art', kind: 'weapons', items: [{ name: 'Sling', state: 'done' }] },
    ],
  }, { db, now: T0 });
  if (!r.ok) throw new Error(r.error);
}
function item(kind: 'audio' | 'weapon', key: string) {
  return FloorL2Schema.parse(buildL2Page(game(), kind, key)).item;
}

/** The search of the project for a picture, once it is in. */
async function usesOfNet() {
  filesUsing(game(), 'art/net.png', ['art/net.png']);
  await measuringDone();
  filesUsing(game(), 'art/net.png', ['art/net.png']);
  await measuringDone();
  return filesUsing(game(), 'art/net.png', ['art/net.png']);
}

describe('a folder that could not be searched', () => {
  it('says why: unknown, no checkout, git missing', () => {
    expect(notSearchable(null)).toBe('Poof does not know the folder of this game.');
    expect(notSearchable(path.join(root, 'nowhere'))).toBe('The game folder could not be read.');
    expect(notSearchable(root)).toContain('not a git checkout');
    put('a.wav'); track();
    expect(notSearchable(root)).toBeUndefined();
    vi.stubEnv('PATH', path.join(root, 'no-such-folder'));
    fs.appendFileSync(path.join(root, '.git', 'index'), '');
    fs.utimesSync(path.join(root, '.git', 'index'), new Date(), new Date(Date.now() + 9000));
    expect(notSearchable(root)).toContain('Git was not found');
  });

  it('gives a sound page no count of files and no "missing"', () => {
    put('audio/bell_01.wav');
    seed();
    const it = item('audio', 'snd-1') as AudioItem;
    expect(it.notSearched).toContain('not a git checkout');
    expect(it.cues?.map((c) => [c.stated, c.found])).toEqual([[3, undefined]]);
    expect(cueState(it.cues![0])).toEqual({ state: 'unknown', text: 'Not known, 3 files stated' });
    expect(silence(it).title).toBe('The game folder was not searched');
  });

  it('does not call a sound missing when it may sit inside an engine package', () => {
    put('Content/Bell.uasset', Buffer.from([0, 1, 2, 0]));
    track();
    seed();
    expect(soundGaps(game()).unread).toContain('.uasset');
    const it = item('audio', 'snd-1') as AudioItem;
    expect(it.cues?.[0].found).toBeUndefined();
    expect(silence(it)).toEqual({ title: 'No sound file found', text: it.unread });
  });

  it('makes a line with no file unknown, and keeps the count of what is known', () => {
    expect(voiceProgress(countVoices([{ state: 'final' }, { state: 'none', unsearched: 'Why.' }])))
      .toEqual({ state: 'unknown', text: '2 lines: 1 final. Whether 1 of them is recorded is not known. Why.' });
  });

  it('says on an asset page that the project was not searched', () => {
    put('art/net.png');
    expect(filesUsing(game(), 'art/net.png', ['art/net.png'])).toEqual({ usesState: 'cannot', usesWhy: expect.stringContaining('not a git checkout') });
  });
});

describe('the search for a picture', () => {
  it('finds a Unity scene that names it by the guid of its .meta', async () => {
    put('art/net.png');
    put('art/net.png.meta', `fileFormatVersion: 2\nguid: ${GUID}\n`);
    put('Assets/Yard.unity', `%YAML 1.1\n  m_Sprite: {fileID: 21300000, guid: ${GUID}, type: 3}\n`);
    track();
    const found = await usesOfNet();
    expect(found.uses).toEqual([{ name: 'Yard', kind: 'scene', path: 'Assets/Yard.unity' }]);
    expect(found.usesById).toBe(true);
  });

  it('says what it could not read when it found nothing', async () => {
    put('art/net.png');
    put('Content/Yard.umap', Buffer.from([0, 1, 2, 0]));
    put('Assets/Baked.asset', Buffer.from([0, 1, 2, 0, 3]));
    track();
    const found = await usesOfNet();
    expect(found.uses).toEqual([]);
    expect(found.usesUnread).toBe('The search could not read 1 .asset, 1 .umap files, which may name it.');
    expect(noUse(found as AssetItem)).toMatch(/^No text file of the project writes this file name out\./);
  });
});

describe('a weapon of a game without combat tables', () => {
  it('is not told what those tables say', () => {
    seed();
    const it = item('weapon', 'guns-1');
    expect(JSON.stringify(it)).not.toContain('combat tables');
  });
});
