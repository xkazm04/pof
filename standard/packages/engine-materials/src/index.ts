/**
 * `@pof-std/engine-materials`: the two looks of the 3D trial and the arithmetic that defines them (phase 3).
 *
 * A look is versioned data: a frozen set of parameters with an id and a hash (`LOOKS`, `lookHash`). The spine names
 * the look in every locked frame, and an executor that was compiled for a different definition refuses the frame
 * instead of drawing with a default.
 *
 * The shading functions here are the normative arithmetic. Each term is one exported function with its formula in
 * its comment, written in operations a fragment shader has (`vec.ts`), and each executor's hand-written shaders are
 * checked against them, term by term, on small fixtures. Everything is linear, scene-referred RGB with sRGB
 * primaries until `toDisplay`, the last step.
 *
 *  - `looks.ts`: the two parameter sets and the per-family table layout; `lookHash.ts`: the hash.
 *  - `inputs.ts`: `SurfaceInputs`, `LightInputs`, the result and its terms, `referenceLight`.
 *  - `sky.ts`: sun visibility and elevation, hemisphere ambient, the sky gradient and glow (`skyColor`).
 *  - `fog.ts`: height fog in closed form, the fog colour, the stylised distance planes.
 *  - `display.ts`: exposure, the display curve, the sRGB transfer, `toByte`.
 *  - `realistic.ts`: Lambert, the GGX lobe, Fresnel, environment specular, `shadeRealistic`.
 *  - `stylised.ts`: detail suppression, the band normal, bands, shade tint, accents, palette, `shadeStylised`.
 *  - `shadeLit.ts`: the entry that takes the path the look names; `water.ts`: `waterColor`.
 *  - `referenceMaterials.ts`: the six materials the looks are tuned against.
 */
export * from './vec.ts';
export * from './looks.ts';
export * from './lookHash.ts';
export * from './inputs.ts';
export * from './display.ts';
export * from './sky.ts';
export * from './fog.ts';
export * from './compose.ts';
export * from './realistic.ts';
export * from './stylised.ts';
export * from './shadeLit.ts';
export * from './water.ts';
export * from './referenceMaterials.ts';
