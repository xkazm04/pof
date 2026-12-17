'use client';

/**
 * A route (`spine`: a story from prologue to finale, a quest's beats) or a loop (`cycle`: the core loop). The room draws
 * it as a strip of stops; the hall as a route of cards with thumbnails and sub-steps, or as a loop of numbered stations.
 */
import { StepsCycle } from './StepsCycle';
import { StepsSpine } from './StepsSpine';
import type { StepsB } from './stepsModel';
import type { Density } from './blockContext';

export function StepsBlock({ b, density }: { b: StepsB; density: Density }) {
  return b.shape === 'cycle' ? <StepsCycle b={b} density={density} /> : <StepsSpine b={b} density={density} />;
}
