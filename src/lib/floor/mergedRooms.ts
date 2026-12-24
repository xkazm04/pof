/** A room that is drawn as one of the views of another room: its records are addressed there. */
export const MERGED_ROOMS: Readonly<Record<string, string>> = { dialogue: 'quests' };

export const drawnIn = (room: string): string => MERGED_ROOMS[room] ?? room;
