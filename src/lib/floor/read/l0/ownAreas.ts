/**
 * L0 areas of what an agent stored for the game itself: a room for each of its collections (`../ownRecords`), and one
 * for its imported asset files, split by whose they are: in the game's own folder, or kept by Poof to help make it.
 */
import type { FloorL0Area } from '@/lib/floor/types';
import { fileReader } from '@/lib/game-status/proof';
import { ASSET_ROOM, assetFiles, countHomes } from '../assetFiles';
import { tally } from '../derive';
import { damagedWords } from '../l1/ownRecords';
import type { FloorGame } from '../game';
import { resolveGameFile } from '../places';
import { ownRecords, ownRooms, recordState, type OwnRoom } from '../ownRecords';

const WORD: Readonly<Record<string, string>> = { missing: 'todo', 'n/a': 'na' };

function collectionArea(game: FloorGame, { room, label, group, collection, count }: OwnRoom): FloorL0Area {
  const records = ownRecords(game, collection.id), damaged = damagedWords(collection, records);
  const file = fileReader(game.id, { gameRoot: game.root });
  const states = tally(records, (r) => { const s = recordState(collection, r, file); return WORD[s] ?? s; });
  const said = Object.keys(states).some((s) => s !== 'unknown');
  return {
    id: room, group, label, state: 'measured',
    metrics: [{ label, value: count, ...(said ? { breakdown: states } : {}) }],
    ...(damaged ? { note: damaged.slice(0, 4000), damage: damaged.slice(0, 4000) } : said ? {} : { note: 'Nobody has said how far each of them is yet' }),
    source: `the collection "${collection.id}", written by ${collection.by}`,
  };
}

function assetArea(game: FloorGame): FloorL0Area[] {
  const n = countHomes(game);
  if (!n) return [];
  // A file in neither folder was never found; one that had a folder and is gone from it now is counted apart.
  const gone = assetFiles(game).filter((f) => f.home && !resolveGameFile(game.id, f.path, { gameRoot: game.root }).ok).length;
  return [{
    id: ASSET_ROOM, group: 'assets', label: 'Asset files', symbol: 'props', state: 'measured',
    metrics: [
      { label: 'in the game', value: n.game, unit: 'files', counts: 'files' }, { label: 'kept by Poof', value: n.poof, unit: 'files', counts: 'files' },
      ...(n.unknown ? [{ label: 'in neither folder', value: n.unknown, unit: 'files', counts: 'files', kind: 'alert' }] : []),
      ...(gone ? [{ label: 'no longer found', value: gone, unit: 'files', kind: 'alert' }] : []),
    ],
    source: 'the imported assets (importAssets), by the folder each file is in',
  }];
}

export const ownAreas = (game: FloorGame): FloorL0Area[] => [...ownRooms(game).map((r) => collectionArea(game, r)), ...assetArea(game)];
