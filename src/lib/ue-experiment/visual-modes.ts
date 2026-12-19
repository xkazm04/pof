/**
 * The visual-check modes, in a module with no server imports, so the Experiment Lab
 * (a client component) can list them without pulling `runner.ts` (node:fs, child_process)
 * into the browser bundle. `runner.ts` re-exports both names.
 */
export type VisualCheckMode = 'hud' | 'texture' | 'lighting' | 'character';

export const VISUAL_CHECK_MODES: readonly VisualCheckMode[] = ['character', 'hud', 'lighting', 'texture'];
