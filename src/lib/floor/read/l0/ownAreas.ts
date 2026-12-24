/**
 * L0 areas of what an agent stored for the game itself: a room for each of its collections (`../ownRecords`), and one
 * for its imported asset files, split by whose they are: in the game's own folder, or kept by Poof to help make it.
 */
import type { FloorL0Area } from '@/lib/floor/types';
import { ASSET_ROOM, assetFiles, countHomes } from '../assetFiles';
import { proofReader } from '../claims';
import { contentsOf } from './ownContents';
import { tally } from '../derive';
import { damagedWords } from '../l1/ownRecords';
import type { FloorGame } from '../game';
import { resolveGameFile } from '../places';
import { ownRecords, ownRooms, recordState, type OwnRoom } from '../ownRecords';

const WORD: Readonly<Record<string, string>> = { missing: 'todo', 'n/a': 'na' };

function collectionArea(game: FloorGame, { room, label, group, collection, count }: OwnRoom): FloorL0Area {
  const records = ownRecords(game, collection.id), damaged = damagedWords(collection, records);
  const file = proofReader(game);
  const graded = records.map((r) => (r.unreadable ? 'unknown' : recordState(collection, r, file)));
  const states = tally(graded, (s) => WORD[s] ?? s);
  const said = Object.keys(states).some((s) => s !== 'unknown');
  // The records are counted by the store and could not be read: that is damage, never an empty or ungraded list.
  const lost = count && !records.length ? 'Its records could not be read.' : damaged?.slice(0, 4000);
  return {
    id: room, group, label, state: 'measured',
    metrics: [{ label, value: count, ...(said ? { breakdown: states } : {}) }],
    ...(lost ? { note: lost, damage: lost } : said ? {} : { note: 'Nobody has said how far each of them is yet' }),
    contents: contentsOf(game, collection, records, graded, count, file),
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
