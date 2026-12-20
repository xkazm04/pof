/**
 * One deterministic damped spring, stepped at the tick rate. Round 12 asks for a single spring primitive used
 * sparingly (25-astra-round12-owned-motion.md, section 4, "Be careful with springs"): a free arm after a sudden stop,
 * the upper body settling under a load, an apron after a turn, the head recovering. Never one per joint, and never on
 * a hand that holds something or a foot that is planted.
 */

/** Ticks per second of the simulation (the plan's global constraint). */
export const TICKS_PER_SECOND = 60;
/** One tick, in seconds. */
export const TICK_SECONDS = 1 / TICKS_PER_SECOND;

export interface SpringState {
  readonly position: readonly number[];
  readonly velocity: readonly number[];
}

export interface SpringParams {
  /** The undamped natural frequency, in hertz. */
  readonly frequency: number;
  /** The damping ratio: 1 is critical (the fastest approach with no overshoot), below 1 overshoots. */
  readonly damping: number;
}

/**
 * Throws a `RangeError` unless the spring can be stepped stably at `dt`. Semi-implicit Euler with h = omega * dt and
 * ratio z moves the error and velocity by the matrix [[1 - h^2, dt (1 - 2 z h)], [-omega^2 dt, 1 - 2 z h]], whose
 * determinant is 1 - 2 z h and trace 2 - h^2 - 2 z h. Both eigenvalues lie inside the unit circle exactly when
 * z h < 1 and h^2 + 4 z h < 4 (the Jury conditions), so those two bounds are the refusal.
 */
export function checkSpring(p: SpringParams, dt: number): void {
  if (!(Number.isFinite(p.frequency) && p.frequency > 0)) throw new RangeError(`spring: the frequency ${p.frequency} must be a positive finite number of hertz`);
  if (!(Number.isFinite(p.damping) && p.damping >= 0)) throw new RangeError(`spring: the damping ${p.damping} must be a finite ratio of at least 0`);
  if (!(Number.isFinite(dt) && dt > 0)) throw new RangeError(`spring: the step dt ${dt} must be a positive finite number of seconds`);
  const h = 2 * Math.PI * p.frequency * dt;
  if (!(p.damping * h < 1 && h * h + 4 * p.damping * h < 4)) {
    throw new RangeError(`spring: ${p.frequency} Hz at damping ${p.damping} cannot be stepped stably at dt ${dt} s (omega dt = ${h.toFixed(3)}; needs damping x omega dt < 1 and (omega dt)^2 + 4 damping omega dt < 4)`);
  }
}

/**
 * One semi-implicit Euler step toward `target` over `dt` seconds: the acceleration omega^2 (target - x) - 2 z omega v
 * updates the velocity first, and the new velocity moves the position. Pure: returns a new state, per component.
 */
export function springStep(s: SpringState, target: readonly number[], dt: number, p: SpringParams): SpringState {
  checkSpring(p, dt);
  const n = s.position.length;
  if (s.velocity.length !== n || target.length !== n) {
    throw new RangeError(`spring: the position (length ${n}), velocity (length ${s.velocity.length}) and target (length ${target.length}) must have one length`);
  }
  const omega = 2 * Math.PI * p.frequency;
  const k = omega * omega;
  const c = 2 * p.damping * omega;
  const position = new Array<number>(n);
  const velocity = new Array<number>(n);
  for (let d = 0; d < n; d++) {
    const v = s.velocity[d] + (k * (target[d] - s.position[d]) - c * s.velocity[d]) * dt;
    velocity[d] = v;
    position[d] = s.position[d] + v * dt;
  }
  return { position, velocity };
}
