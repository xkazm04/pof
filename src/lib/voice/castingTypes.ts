/**
 * Client-safe casting shapes (no node imports): the Casting page imports these, while the server read model
 * (`castingView.ts`, which reads files and the database) re-exports them.
 */
export type CastingGroup = 'Lead' | 'Souls' | 'Bosses' | 'Cast';
export const CASTING_GROUPS: readonly CastingGroup[] = ['Lead', 'Souls', 'Bosses', 'Cast'];

/** The owner's standing request for voices: their words (if any) and when. */
export interface CastRequest { direction: string | null; askedAt: number }

export interface CastingCharacter {
  id: string; title: string; hasArt: boolean; cast: boolean;
  /** The cast voice's name; absent while nobody is cast. */
  castName?: string;
  /** The owner asked for voices and no newer round has arrived. */
  asked?: boolean;
  /** One line: who they are (art.json `$roles`, else the bible's id line). */
  role: string;
  group: CastingGroup;
  /** Rounds so far, and whether one waits for the owner's verdicts. */
  rounds: number;
  open: boolean;
}
