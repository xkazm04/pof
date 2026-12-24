/**
 * `readFromGame` of `poof_status_get { part: "rooms" }`: of quests, enemies and abilities, the rooms Poof fills from the game's
 * own files. For most games it is empty, and then the agent records them.
 */
type Rec = Record<string, unknown>;
const isObj = (v: unknown): v is Rec => v !== null && typeof v === 'object' && !Array.isArray(v);

const FILE_ROOMS = ['quests', 'enemies', 'abilities'];
/** How the plan names a source that is a file of the game (`read/l0/snapshotAreas`). */
const FROM_FILES = /^(combat lab|quest ledger) \(/;

export async function withFileRooms(rooms: Rec, floor: () => Promise<unknown>): Promise<Rec> {
  try {
    const l0 = await floor();
    const areas = isObj(l0) && Array.isArray(l0.areas) ? l0.areas.filter(isObj) : undefined;
    if (!areas) throw new Error('the plan has no areas');
    const readFromGame = areas.filter((a) => FILE_ROOMS.includes(String(a.id)) && FROM_FILES.test(String(a.source ?? ''))).map((a) => a.id);
    return { ...rooms, readFromGame };
  } catch (e) {
    return { ...rooms, readFromGameUnknown: `the Floor Plan could not be read (${e instanceof Error ? e.message : String(e)})` };
  }
}
