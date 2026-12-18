/**
 * The fixed-step clock. The simulation counts whole frames at 60 Hz; the host measures elapsed
 * milliseconds and hands them in. The core never reads a clock of its own.
 */

export const SIM_HZ = 60;
export const FRAME_MS = 1000 / SIM_HZ;

// Absorbs float error so that an exact multiple of FRAME_MS lands on its own frame.
const EPS = 1e-6;

/** The frame that contains `ms` (milliseconds since the same origin as frame 0). */
export function msToFrame(ms: number): number {
  return Math.floor((ms * SIM_HZ) / 1000 + EPS);
}

/** The start of `frame` in milliseconds. */
export function frameToMs(frame: number): number {
  return (frame * 1000) / SIM_HZ;
}

/** Plain-state accumulator: the current frame plus the milliseconds not yet spent on a whole frame. */
export interface StepperState {
  frame: number;
  carryMs: number;
}

export interface StepperAdvance {
  stepper: StepperState;
  /** Whole frames to simulate now. */
  frames: number;
  /** Milliseconds dropped because the backlog exceeded `maxFrames` (a hitch, not a speed-up). */
  droppedMs: number;
}

export function createStepper(frame = 0): StepperState {
  return { frame, carryMs: 0 };
}

/**
 * Add `elapsedMs` of host time and return how many whole frames to run. A backlog beyond
 * `maxFrames` is dropped rather than replayed, so a long stall never turns into a burst.
 */
export function advanceStepper(stepper: StepperState, elapsedMs: number, maxFrames = 8): StepperAdvance {
  const total = stepper.carryMs + (Number.isFinite(elapsedMs) && elapsedMs > 0 ? elapsedMs : 0);
  let frames = msToFrame(total);
  let carryMs = Math.max(0, total - frames * FRAME_MS);
  let droppedMs = 0;
  if (frames > maxFrames) {
    droppedMs = total - maxFrames * FRAME_MS;
    frames = maxFrames;
    carryMs = 0;
  }
  return { stepper: { frame: stepper.frame + frames, carryMs }, frames, droppedMs };
}
