/**
 * The call that repairs stored data Poof can not read. The snapshot's `repair` (`src/lib/game-status/unreadable.ts`,
 * `snapshot.ts`) says it as an op followed by the part, in words; an agent needs the op and its fields apart.
 * `status.test.ts` reads those files and fails when a repair appears that has no call here.
 */

/** repair -> the op and the fields to send with it. `<id>` is the unreadable entry's id. */
export const REPAIR_CALLS: Record<string, string> = {
  'setProduction acts': 'op: "setProduction", acts',
  'setProduction characters': 'op: "setProduction", characters',
  'setProduction inventory': 'op: "setProduction", inventory',
  'setProduction metrics': 'op: "setProduction", metrics',
  'setProduction economy': 'op: "setProduction", economy',
  'setProduction achievements': 'op: "setProduction", achievements',
  'setProduction with acts, characters and inventory together': 'op: "setProduction", acts, characters, inventory',
  setRecords: 'op: "setRecords", collection: "<id>", records',
  'setRecords with parts': 'op: "setRecords", collection: "<id>", parts',
  setView: 'op: "setView", target: "<id>", room',
  logWork: 'op: "logWork", id: "<id>", title, state',
  'setMeta milestones': 'op: "setMeta", milestones',
  setLore: 'op: "setLore", lore',
  setSurvey: 'op: "setSurvey", survey',
  setStructure: 'op: "setStructure", groups, areas, reason',
  'importAssets with media': 'op: "importAssets", assets: [{ id: "<id>", name, media }]',
  'fixProblem, then openProblem with a new id': 'op: "fixProblem", id: "<id>" }, then poof_status_write { op: "openProblem", kind, dimension, severity, title, action',
};

export function repairCall(gameId: string, repair: unknown, id: unknown): string {
  const known = REPAIR_CALLS[String(repair)];
  // A repair this tool does not know yet: the op is its first word.
  const fields = known ?? `op: "${String(repair).split(/[\s,]+/)[0]}", …`;
  return `poof_status_write { gameId: "${gameId}", ${fields.replace('<id>', String(id ?? '<id>'))} }`;
}
