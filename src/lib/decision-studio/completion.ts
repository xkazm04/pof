/** When a design decision counts as settled, and the work run that says a game was handed off. Pure and client-safe. */

export const SETTLED_STATES: readonly string[] = ['confirmed', 'locked', 'evidenced', 'na'];

export const isSettled = (state: string | undefined): boolean => !!state && SETTLED_STATES.includes(state);

/** The planned work run the handoff logs (`floorPlanHandoff.ts`); its presence in the snapshot means "handed off". */
export const HANDOFF_WORK_TITLE = 'Fill the Floor Plan rooms';
