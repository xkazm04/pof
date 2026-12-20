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
 * What a shader port must do to agree with these numbers:
 *  - Declare `precision highp float;` in fragment shaders. WebGL2's default there is `mediump`, which may be 16
 *    bits: the specular lobe, the fog exponentials and the water accent's edge do not survive it. The package's
 *    tests show the arithmetic agrees with itself in float32 (highp) to within one displayed byte.
 *  - Write the GGX denominator near its peak without cancellation: `1 - N.H^2` is `|N x H|^2`, so
 *    `d = dot(cross(N, H), cross(N, H)) + N.H^2 alpha^2` (see `specularLobe`).
 *
 *  - `looks.ts`: the two parameter sets and the per-family table layout; `lookHash.ts`: the hash.
 *  - `inputs.ts`: `SurfaceInputs`, `LightInputs`, the result and its terms, `referenceLight`.
 *  - `sky.ts`: sun visibility and elevation, hemisphere ambient, the sky gradient and glow (`skyColor`).
 *  - `fog.ts`: height fog in closed form, the fog colour, the stylised distance planes.
 *  - `display.ts`: exposure (`applyExposure`), the display curve, the sRGB transfer, `toByte`.
 *  - `compose.ts`: the emissive (`addEmissive`) and the last steps both looks share.
 *  - `realistic.ts`: Lambert, the GGX lobe, Fresnel, environment specular, `shadeRealistic`.
 *  - `stylised.ts`: detail suppression, the band normal, bands, the stylised sun, shade tint and shade form,
 *    accents, palette, `shadeStylised`.
 *  - `shadeLit.ts`: the entry that takes the path the look names.
 *  - `water.ts`: `waterBodyLight`, `waterGlint`, `waterColor`.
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
