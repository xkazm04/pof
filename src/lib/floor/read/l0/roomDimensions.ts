/**
 * Which decisions a room holds: a decision (`systems.save`) or a whole decision area (`rights`). The plan's tile counts
 * exactly the decisions its room lists, and a recorded problem reaches the room that lists its decision. Pure and free of
 * server imports: the plan reads it in the browser. The room's own list is `DECISION_ROOMS` (`../l1/snapshot.ts`); a test
 * keeps the two equal.
 */
export const ROOM_DIMENSIONS: Readonly<Record<string, readonly string[]>> = {
  vision: ['vision', 'ship', 'rights'],
  controls: ['play.input', 'play.verbs', 'play.camera', 'systems.accessibility'],
  'ai-difficulty': ['play.difficulty', 'systems.ai', 'play.playtest'],
  saving: ['systems.save'],
  combat: ['systems.combat', 'play.verbs', 'play.loop'],
  economy: ['systems.economy', 'play.progression', 'play.loop'],
};

const under = (dimension: string, prefix: string) => dimension === prefix || dimension.startsWith(`${prefix}.`);

/** The decisions of a room among those a game has. */
export const dimensionsOf = (room: string, all: readonly string[]): string[] =>
  all.filter((d) => ROOM_DIMENSIONS[room]?.some((p) => under(d, p)));

/** The one room a decision belongs to: the room that names it most exactly, then the room that names it earliest. */
export function roomOfDimension(dimension: string, holds: (room: string) => boolean): string | null {
  let best: { room: string; exact: number; at: number } | null = null;
  for (const [room, list] of Object.entries(ROOM_DIMENSIONS)) {
    if (!holds(room)) continue;
    list.forEach((p, at) => {
      if (under(dimension, p) && (!best || p.length > best.exact || (p.length === best.exact && at < best.at))) best = { room, exact: p.length, at };
    });
  }
  return (best as { room: string } | null)?.room ?? null;
}
