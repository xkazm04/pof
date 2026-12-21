/**
 * `FloorL2.mediaFacts` (`@/lib/floor/read/l2/media`): the ingest facts of a page's GIFs and audio, keyed by media
 * path, in the shape the Desk reads (`frameMs`, `strip` as a media-route URL, `durationS`, `peaks` 0-100). A file
 * ingest measured nothing for gets no entry, and a page with none carries no key.
 */
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FloorL2Schema } from '@/lib/floor/types';
import { buildL2Page } from '@/lib/floor/read/l2';
import type { FloorGame } from '@/lib/floor/read/game';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { setProduction } from '@/lib/game-status/productionWrites';
import { importAssets } from '@/lib/game-status/writes';
import { REGISTERED_GAME_SHAPE } from '@/lib/games/registry';

const G = 'lanternfall';
const T0 = new Date('2026-12-21T10:00:00.000Z');
let db: Database.Database;
beforeEach(() => { db = new Database(':memory:'); });
afterEach(() => { db.close(); });

function must<T>(r: { ok: true; data: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(r.error);
  return r.data;
}

function game(): FloorGame {
  return { id: G, def: { id: G, title: 'Lanternfall', engine: { kind: 'web', root: null }, ...REGISTERED_GAME_SHAPE }, root: null, snapshot: buildSnapshot(G, T0, { db }), db, now: T0, dataIds: [G] };
}

function seed(measured: boolean): void {
  const o = { db, now: T0 };
  must(setProduction(G, {
    acts: [{ id: 'prologue', label: 'Prologue' }],
    characters: [{ id: 'ines', name: 'Ines', acts: ['prologue'], facets: { animation: { items: [{ label: 'Walk', state: 'partial' }] }, sound: { items: [{ label: 'Lines', state: 'partial' }] } } }],
    inventory: [],
  }, o));
  const gif = { type: 'gif', basis: 'derived', from: 'sheets/ines_walk.png', for: { node: 'characters', id: 'ines', stage: 'animation' }, bytes: 2048 };
  const ogg = { type: 'audio', basis: 'real', from: 'audio/ines-1.ogg', text: 'Who lit this?', for: { node: 'characters', id: 'ines', stage: 'voice' }, bytes: 512 };
  must(importAssets(G, [
    { id: 'media/character/ines/walk.gif', name: 'Walk cycle', media: measured ? { ...gif, frames: [80, 120], durationMs: 200, strip: 'strips/media/character/ines/walk.strip.png' } : { ...gif, frames: 2 } },
    { id: 'media/voice/ines-1.ogg', name: 'Line', media: measured ? { ...ogg, durationMs: 1500, peaks: [0, 0.5, 0.123] } : ogg },
  ], o));
}

describe('L2 media facts', () => {
  it('carries measured GIF and audio facts keyed by media path', () => {
    seed(true);
    const p = FloorL2Schema.parse(buildL2Page(game(), 'character', 'ines'));
    expect(p.mediaFacts).toEqual({
      'media/character/ines/walk.gif': {
        frameMs: [80, 120], durationS: 0.2,
        strip: `/api/games/${G}/files/media?path=${encodeURIComponent('strips/media/character/ines/walk.strip.png')}`,
      },
      'media/voice/ines-1.ogg': { durationS: 1.5, peaks: [0, 50, 12.3] },
    });
  });

  it('carries no key when ingest measured nothing', () => {
    seed(false);
    const p = FloorL2Schema.parse(buildL2Page(game(), 'character', 'ines'));
    expect(p.mediaFacts).toBeUndefined();
  });
});
