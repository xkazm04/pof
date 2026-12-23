/**
 * L0 areas of what an agent stored for the game itself: a room for each of its collections (`../ownRecords`), and one
 * for its imported asset files, split by whose they are: in the game's own folder, or kept by Poof to help make it.
 */
import type { FloorL0Area } from '@/lib/floor/types';
import { ASSET_ROOM, countHomes } from '../assetFiles';
import { tally } from '../derive';
import { damagedWords } from '../l1/ownRecords';
import type { FloorGame } from '../game';
import { ownRecords, ownRooms, recordState, type OwnRoom } from '../ownRecords';

const WORD: Readonly<Record<string, string>> = { missing: 'todo', 'n/a': 'na' };

function collectionArea(game: FloorGame, { room, label, group, collection, count }: OwnRoom): FloorL0Area {
  const records = ownRecords(game, collection.id), damaged = damagedWords(collection, records);
  const states = tally(records, (r) => { const s = recordState(collection, r); return WORD[s] ?? s; });
  const said = Object.keys(states).some((s) => s !== 'unknown');
  return {
    id: room, group, label, state: 'measured',
    metrics: [{ label, value: count, ...(said ? { breakdown: states } : {}) }],
    ...(damaged ? { note: damaged.slice(0, 4000) } : said ? {} : { note: 'Nobody has said how far each of them is yet' }),
    source: `the collection "${collection.id}", written by ${collection.by}`,
  };
}

function assetArea(game: FloorGame): FloorL0Area[] {
  const n = countHomes(game);
  if (!n) return [];
  return [{
    id: ASSET_ROOM, group: 'assets', label: 'Asset files', symbol: 'props', state: 'measured',
    metrics: [
      { label: 'in the game', value: n.game, unit: 'files' }, { label: 'kept by Poof', value: n.poof, unit: 'files' },
      ...(n.unknown ? [{ label: 'in neither folder', value: n.unknown, unit: 'files' }] : []),
    ],
    source: 'the imported assets (importAssets), by the folder each file is in',
  }];
}

export const ownAreas = (game: FloorGame): FloorL0Area[] => [...ownRooms(game).map((r) => collectionArea(game, r)), ...assetArea(game)];
