/**
 * The sun the world's light maps were baked with, a unit vector from the ground toward the sun: normalize(0.45, 0.70,
 * 0.55), elevation about 44.6 degrees, from +x +z. The cooked world does not record it, so a runtime that lights a
 * world takes this as the default sun direction, and a shadow cast by the map then agrees with the baked one. It
 * restates `SUN_DIRECTION` of `@pof-std/trial-world` (whose code digest keys its bake cache, so it is not edited to
 * import this): a test on each side pins it to the same numbers.
 */
export const BAKED_SUN_DIRECTION: readonly [number, number, number] = /* @__PURE__ */ (() => {
  const l = Math.hypot(0.45, 0.7, 0.55);
  return Object.freeze([0.45 / l, 0.7 / l, 0.55 / l] as [number, number, number]);
})();
