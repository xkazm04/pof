/**
 * Server-only: where the plan and the rooms say what can no longer be read (`snapshot.unreadable`). A room that lost
 * its data says so, and never reads as one nobody has written.
 */
import type { Unreadable } from '@pof-std/contracts';
import type { FloorL0Area, FloorL1 } from '@/lib/floor/types';
import { ASSET_ROOM } from './assetFiles';
import type { FloorGame } from './game';

/** The room a lost production of inventory groups is said in: the groups' own ids are lost with them. */
export const INVENTORY_ROOM = 'production-inventory';

const PART_ROOM: Readonly<Record<string, { id: string; group: string; label: string }>> = {
  acts: { id: 'acts', group: 'story', label: 'Story acts and beats' },
  characters: { id: 'characters', group: 'assets', label: 'Characters' },
  inventory: { id: INVENTORY_ROOM, group: 'assets', label: 'Equipment, art and sound' },
  metrics: { id: 'tech', group: 'core', label: 'Tech' },
  achievements: { id: 'achievements', group: 'story', label: 'Achievements' },
  economy: { id: 'economy', group: 'story', label: 'Economy / progression' },
};

const all = (game: FloorGame): readonly Unreadable[] => game.snapshot?.unreadable ?? [];

/** The rooms an entry is said in. What has no room of its own is said in Vision, the plan's overview. */
function roomsOf(game: FloorGame, u: Unreadable): string[] {
  // A whole damaged production loses every part; which of them were written is lost with it.
  if (u.what === 'production') return u.id ? [PART_ROOM[u.id]?.id ?? 'vision'] : Object.values(PART_ROOM).map((r) => r.id);
  if (u.what === 'media') return [ASSET_ROOM];
  if (u.what === 'survey') return (game.snapshot?.production?.inventory ?? []).filter((g) => g.kind === 'environments').map((g) => g.id);
  if (u.what === 'work' || u.what === 'milestones' || u.what === 'view' || u.what === 'structure') return ['vision'];
  return []; // records and parts lists: their own room says it (`l1/ownRecords`); problems: where they are listed.
}

/** What the room says, or undefined when nothing it shows was lost. */
export function damageOf(game: FloorGame, room: string): string | undefined {
  const words = all(game).filter((u) => roomsOf(game, u).includes(room)).map((u) => u.words);
  return words.length ? [...new Set(words)].join(' ').slice(0, 4000) : undefined;
}

const both = (first: string, rest: string | undefined) => [first, rest].filter(Boolean).join(' ').slice(0, 4000);

/** A tile says it in its note and its `damage`; a lost part with no tile of its own gets one, so it is not taken for never written. */
export function withDamage(game: FloorGame, areas: readonly FloorL0Area[]): FloorL0Area[] {
  if (!all(game).length) return [...areas];
  const out = areas.map((a) => {
    const lost = damageOf(game, a.id);
    return lost ? { ...a, note: both(lost, a.note), damage: both(lost, a.damage) } : a;
  });
  const have = new Set(out.map((a) => a.id));
  for (const room of Object.values(PART_ROOM)) {
    const note = have.has(room.id) || room.id === 'economy' ? undefined : damageOf(game, room.id);
    if (note) out.push({ ...room, state: 'partial', metrics: [], note, damage: note, source: 'the stored production, which can not be read' });
  }
  return out;
}

/** The room says it: in its margin note, and as a list when it has no rows to show. */
export function sayInRoom(game: FloorGame, room: string, title: string, built: FloorL1 | null): FloorL1 | null {
  const lost = damageOf(game, room);
  if (!lost) return built;
  const list = { title: 'Can not be read', items: [lost], source: 'The store of this game, read now.' };
  if (!built) {
    return { gameId: game.id, node: room, title, source: list.source, real: true, kindHint: 'info', rows: [], facets: [], lists: [list], note: lost };
  }
  return { ...built, note: [lost, built.note].filter(Boolean).join(' ').slice(0, 4000), ...(built.rows.length ? {} : { lists: [list, ...(built.lists ?? [])] }) };
}
