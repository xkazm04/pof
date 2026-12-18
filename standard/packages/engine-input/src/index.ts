/**
 * `@pof-std/engine-input` - named actions for Poof engine games, stamped by their own event time.
 *
 * The pure core (`createInputCore`) turns raw presses into action records and keeps a short
 * buffer for timing windows; the DOM binding (`bindInput`, `createGamepadPoller`) feeds it. The
 * sim-frame mapping is the game's `InputClock` seam: this package owns no clock.
 */
export * from './actions.ts';
export * from './core.ts';
export * from './dom.ts';
