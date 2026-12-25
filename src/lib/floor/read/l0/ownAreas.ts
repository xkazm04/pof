/**
 * L0 areas of what an agent stored for the game itself: a room for each of its collections (`../ownRecords`), and one
 * for its imported asset files, split by whose they are: in the game's own folder, or kept by Poof to help make it.
 */
import type { FloorL0Area } from '@/lib/floor/types';
import { ASSET_ROOM, countHomes } from '../assetFiles';
import { proofReader } from '../claims';
import { contentsOf } from './ownContents';
import { tally } from '../derive';
import { damagedWords, lostRecordsWords } from '../l1/ownRecords';
import type { FloorGame } from '../game';
import { ownRecords, ownRooms, recordState, type OwnRoom } from '../ownRecords';

const WORD: Readonly<Record<string, string>> = { missing: 'todo', 'n/a': 'na' };

function collectionArea(game: FloorGame, { room, label, group, collection, count }: OwnRoom): FloorL0Area {
  const records = ownRecords(game, collection.id), damaged = damagedWords(collection, records);
  const file = proofReader(game);
  const graded = records.map((r) => (r.unreadable ? 'unknown' : recordState(collection, r, file)));
  const states = tally(graded, (s) => WORD[s] ?? s);
  const said = Object.keys(states).some((s) => s !== 'unknown');
  // The records are counted by the store and could not be read: that is damage, never an empty or ungraded list.
  const lost = count && !records.length ? lostRecordsWords(count) : damaged?.slice(0, 4000);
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
  return [{
    id: ASSET_ROOM, group: 'assets', label: 'Asset files', symbol: 'props', state: 'measured',
    // Every import is in exactly one of these, so the tile's sum is all of them and none that is gone counts as there.
    metrics: [
      { label: 'in the game', value: n.game, unit: 'files', counts: 'files' }, { label: 'kept by Poof', value: n.poof, unit: 'files', counts: 'files' },
      ...(n.neither ? [{ label: 'in neither folder', value: n.neither, unit: 'files', counts: 'files', kind: 'alert' }] : []),
      ...(n.gone ? [{ label: 'not there any more', value: n.gone, unit: 'files', counts: 'files', kind: 'alert' }] : []),
      ...(n.notKnown ? [{ label: 'not known (game folder not reached)', value: n.notKnown, unit: 'files', counts: 'files' }] : []),
    ],
    source: 'the imported assets (importAssets), by the folder each file is in',
  }];
}

export const ownAreas = (game: FloorGame): FloorL0Area[] => [...ownRooms(game).map((r) => collectionArea(game, r)), ...assetArea(game)];
