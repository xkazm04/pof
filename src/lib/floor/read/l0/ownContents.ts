/**
 * What a room of a game's own list sends the plan: how far each step is over all its records, the first records by
 * name, and a few of their pictures. Bounded whatever the list holds: {@link OWN_RECORDS_SENT} names,
 * {@link OWN_SHOTS_SENT} pictures out of at most twice as many looked for, so no folder is ever listed.
 */
import { OWN_RECORDS_SENT, OWN_SHOTS_SENT, type OwnContents } from '@/lib/floor/model/l0';
import { mediaKind } from '@/lib/floor/mediaKind';
import type { L1Coverage } from '@/lib/floor/types';
import type { Collection, GameRecord } from '@/lib/game-status/records';
import type { ProofRead } from '@/lib/game-status/proof';
import { trunc } from '../derive';
import type { FloorGame } from '../game';
import { partCoverage } from '../ownRecords';
import { pofGameDir, resolveGameFile } from '../places';
import { namedImagePath } from './snapshotAreas';

const NAME_MAX = 80;
const SAID: Readonly<Partial<Record<L1Coverage, 'done' | 'reported' | 'partial' | 'missing' | 'na'>>> = { done: 'done', reported: 'reported', partial: 'partial', missing: 'missing', 'n/a': 'na' };

function stepsOf(c: Collection, records: readonly GameRecord[], file: ProofRead): OwnContents['steps'] {
  return c.parts.map((part) => {
    const n = { done: 0, reported: 0, partial: 0, missing: 0, na: 0 };
    for (const r of records) {
      const said = r.unreadable ? undefined : SAID[partCoverage(r.parts?.[part.id], file)];
      if (said) n[said]++;
    }
    return { label: trunc(part.label, NAME_MAX) ?? part.id, ...n };
  });
}

/** The picture a record names, else the first picture among its files. */
const pictureOf = (r: GameRecord): unknown => r.image ?? (() => { const f = r.files?.find((x) => mediaKind(x.path) === 'picture'); return f ? { path: f.path } : undefined; })();

function shotsOf(game: FloorGame, records: readonly GameRecord[]): { shots: OwnContents['shots']; pictured: number } {
  const named = records.flatMap((r) => { const image = pictureOf(r); return image ? [{ r, image }] : []; });
  const shots: OwnContents['shots'] = [];
  if (!named.length) return { shots, pictured: 0 };
  const places = { gameRoot: game.root, pofDir: pofGameDir(game.id) };
  for (const { r, image } of named.slice(0, OWN_SHOTS_SENT * 2)) {
    if (shots.length === OWN_SHOTS_SENT) break;
    const rel = namedImagePath(game, image);
    if (!rel || rel.length > 400 || mediaKind(rel) !== 'picture') continue;
    // One look says both that it can be served and whose it is.
    const at = resolveGameFile(game.id, rel, places);
    if (at.ok) shots.push({ name: trunc(r.name, NAME_MAX) ?? r.id, path: rel, ...(at.data.place === 'pof' ? { poof: true as const } : {}) });
  }
  return { shots, pictured: named.length };
}

/** `graded` is each record's state, in the order of `records`; `total` is what the store counts. */
export function contentsOf(game: FloorGame, c: Collection, records: readonly GameRecord[], graded: readonly L1Coverage[], total: number, file: ProofRead): OwnContents {
  return {
    total,
    steps: records.length ? stepsOf(c, records, file) : [],
    records: records.slice(0, OWN_RECORDS_SENT).map((r, i) => {
      const state = r.unreadable ? ('unreadable' as const) : SAID[graded[i]];
      return { name: trunc(r.name, NAME_MAX) ?? r.id, ...(state ? { state } : {}) };
    }),
    ...shotsOf(game, records),
  };
}
