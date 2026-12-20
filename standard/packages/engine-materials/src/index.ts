/**
 * `@pof-std/engine-materials`: the two looks of the 3D trial and the arithmetic that defines them (phase 3).
 *
 * A look is versioned data: a frozen set of parameters with an id and a hash. The spine names the look in every
 * locked frame, and an executor that was compiled for a different definition refuses the frame instead of drawing
 * with a default. The shading functions here are the normative arithmetic: the CPU reference and each GPU
 * executor's hand-written shaders are checked against them, term by term, on small fixtures.
 *
 * The modules arrive with their task; see docs/superpowers/plans/2026-12-20-poof-3d-trial-phase3-looks.md.
 */

/** The looks the trial builds. `-v1` is part of the id: a changed look is a new id or a new hash, never a silent edit. */
export const LOOK_IDS = ['realistic-v1', 'stylised-v1'] as const;
export type LookId = (typeof LOOK_IDS)[number];
