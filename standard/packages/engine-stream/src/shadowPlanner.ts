/**
 * The shadow planner (phase 3 plan P14, Task 9 ruling 6): the frame's one shadow map, decided in the runtime and sent
 * in the locked frame, so every executor draws the same projection from the same casters.
 */

/** What a caller may change about the shadow map; every value has a default (`DEFAULT_SHADOW_OPTIONS`). */
export interface ShadowOptions {
  /** Texels per side of the square map. */
  mapSize: number;
  /** Metres of world the map spans per side; `extent / mapSize` is the frame's `texelWorld`. */
  extent: number;
  /** Metres; see `FrameShadow.depthBias`. */
  depthBias: number;
  /** Metres; see `FrameShadow.normalBias`. */
  normalBias: number;
  /** See `FrameShadow.fadeStart`. */
  fadeStart: number;
  /** The ground height the map is centred at; omitted: the height of the resident terrain under the camera. */
  groundHeight?: number;
}

/**
 * 1024 texels over 64 m: 0.0625 m a texel. The biases keep a flat lit receiver free of acne under the 3 by 3 filter:
 * across the filter a neighbour texel's stored depth can lie up to 1.5 texels times tan(angle to the sun) nearer the
 * light than the receiver (0.095 m with the baked sun on flat ground, where tan is about 1); the receiver's margin is
 * `depthBias + normalBias / cos(angle)`, 0.05 + 0.1 / 0.70 = 0.19 m there, twice the need, and it grows as the surface
 * turns from the sun as fast as the need does (`shadowPlanner.test.ts` checks flat ground at three sun heights).
 */
export const DEFAULT_SHADOW_OPTIONS: Readonly<Omit<ShadowOptions, 'groundHeight'>> = Object.freeze({ mapSize: 1024, extent: 64, depthBias: 0.05, normalBias: 0.1, fadeStart: 0.75 });
