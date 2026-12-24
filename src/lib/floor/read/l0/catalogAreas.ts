/**
 * L0 areas of a game that keeps its records in catalogs (`@/lib/records`): each catalog is a `measured` room with its
 * number of records and how many of them have any production step written. The steps themselves are graded in the room
 * and on the record's page (`l2/stepGrade`), never here.
 *
 * Name, group and order of a catalog's room are the vocabulary's (`records/catalogs.json`; one it does not name lands in
 * `assets` under its own name). The other areas of such a game say what measures them, or that nothing does.
 */
import { listStepResults } from '@/lib/records/store';
import { catalogDecl, catalogLabel, stepLabels } from '@/lib/records/vocabulary';
import type { FloorL0Area } from '@/lib/floor/types';
import type { FloorGame } from '../game';
import { flowRows, moneyRows, NO_MONEY } from '../l1/moneyFlows';
import { catalogEntities, catalogsOf, type GameCatalog } from '../l2/catalog';
import { storeRead } from '../storeRead';
import { sharedRows } from './sharedCatalog';

type Area = FloorL0Area;

const CURVES = 'progression-curves';
const RECORDS_UNREAD = 'Its entries could not be read';
const STEPS_UNREAD = 'The results of its production steps could not be read';
const NOT_WRITTEN = 'Nothing is written here yet';

/** Where the plan draws a catalog's room. */
export const roomOfCatalog = (catalogId: string): { group: string; label: string } => ({ group: catalogDecl(catalogId)?.area?.group ?? 'assets', label: catalogLabel(catalogId) });

/**
 * Records with at least one production step written (a blocked step is written: Partial, not missing), among the ones the
 * room lists. Undefined when the results can not be read (logged): never "none started".
 */
function startedEntries(catalogId: string): { started: number; 'not started': number } | undefined {
  const results = storeRead(`the results of ${catalogId}`, undefined, () => listStepResults(catalogId));
  if (!results) return undefined;
  const steps = new Set(stepLabels(catalogId)), ids = catalogEntities(catalogId).map((e) => e.id);
  const touched = new Set(results.filter((a) => steps.has(a.step)).map((a) => a.entityId));
  const started = ids.filter((id) => touched.has(id)).length;
  return { started, 'not started': ids.length - started };
}

function catalogArea(game: FloorGame, c: GameCatalog): Area {
  const id = c.catalogId, base = { id, ...roomOfCatalog(id) };
  if (c.entityCount === undefined) return { ...base, state: 'no-source', metrics: [], note: RECORDS_UNREAD, damage: RECORDS_UNREAD };
  const counted = c.entityCount > 0 && c.steps.length > 0, breakdown = counted ? startedEntries(id) : undefined;
  const shared = sharedRows(game, id);
  const note = !c.entityCount ? NOT_WRITTEN : counted && !breakdown ? STEPS_UNREAD : catalogDecl(id)?.area?.note;
  return {
    ...base, state: 'measured', metrics: [{ label: 'entities', value: c.entityCount, ...(breakdown ? { breakdown } : {}) }],
    ...(shared ? { shared } : {}), source: `the records of the catalog "${id}" and the results of their production steps`, ...(note ? { note } : {}),
    ...(note === STEPS_UNREAD ? { damage: note } : {}),
  };
}

/** The Economy room: the money flows its currencies have written, and the progression curves, which have no room of their own. */
function economyArea(game: FloorGame, curves: GameCatalog | undefined): Area {
  const flows = flowRows(moneyRows(game)).length, n = curves?.entityCount;
  const shared = curves ? sharedRows(game, CURVES) : undefined;
  const metrics = [...(flows ? [{ label: 'money flows', value: flows }] : []), ...(n ? [{ label: 'progression curves', value: n }] : [])];
  const unread = curves && n === undefined ? RECORDS_UNREAD : n && !startedEntries(CURVES) ? STEPS_UNREAD : undefined;
  return {
    id: 'economy', group: 'story', label: 'Economy / progression', state: metrics.length ? 'partial' : 'no-source', metrics, ...(shared ? { shared } : {}),
    note: unread ?? (flows ? 'What the design states, not measured in play' : NO_MONEY),
    ...(unread ? { damage: unread } : {}),
    ...(metrics.length ? { source: `the design of each currency, and the records of the catalog "${CURVES}"` } : {}),
  };
}

/** The areas a catalog game derives, in the vocabulary's order, plus its other areas. */
export function catalogAreas(game: FloorGame): Area[] {
  const cats = catalogsOf(game);
  if (!cats.length) return [];
  const none = (id: string, group: string, label: string, note: string): Area => ({ id, group, label, state: 'no-source', metrics: [], note });
  return [
    ...cats.filter((c) => !catalogDecl(c.catalogId)?.partOf).map((c) => catalogArea(game, c)),
    economyArea(game, cats.find((c) => c.catalogId === CURVES)),
    none('ai-difficulty', 'gameplay', 'AI and difficulty', 'Nothing records difficulty or tests the AI yet'),
    none('tech', 'core', 'Tech', 'No frame rate or size has been measured for this game yet'),
    ...(game.snapshot ? [] : [none('vision', 'core', 'Vision', 'No decisions are recorded for this game yet')]),
  ];
}
