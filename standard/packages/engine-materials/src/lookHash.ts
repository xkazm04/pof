/**
 * The hash of a look: FNV-1a, 32 bit, over a canonical encoding of the shading rules revision, its id and its
 * parameters. The frame names the look by id and hash, and an executor compiled for another definition, or for other
 * shading rules, refuses the frame instead of drawing with it.
 *
 * The encoding, byte by byte:
 *  0. from revision 2 on, the shading rules revision as a little-endian u32 (revision 1, the rules up to the phase 3
 *     correction round, wrote nothing here, so every frame, capture and trace made before it names revision 1);
 *  1. the id: each UTF-16 code unit as two bytes, low byte first, then two zero bytes;
 *  2. for each parameter key in ascending code-unit order: the key, written like the id; one tag byte (0 for a
 *     number, 1 for a list); the count of numbers as a little-endian u32 (1 for a number); then each number as a
 *     little-endian float32.
 * Float32 because that is what a shader uniform holds: two definitions that differ only below float32 precision
 * shade the same and hash the same. The order the keys were written in does not matter.
 */

/**
 * The revision of the shading rules this build implements: the arithmetic of this package and the version 3 fragment
 * rules of `@pof-std/engine-render3d` (`litRules.ts`). It is raised whenever that arithmetic changes in a way a frame
 * could show, even when no look parameter does, so a look's identity changes with it: every earlier capture and replay
 * expectation then names another hash, and an executor built with other rules refuses the frame. Revision 2 is the
 * correction round of phase 3 (ledger R48): water reflects the sky only and turns its second wave sample, the stylised
 * shade has a tone by side, and the shadow filter weighs its nine comparisons by the receiver's place in its texel.
 */
export const SHADING_RULES_REVISION = 2;

/** Anything with an id and a flat record of numbers and lists of numbers. Both looks are this. */
export interface HashableLook {
  readonly id: string;
  readonly params: Readonly<Record<string, number | readonly number[]>>;
}

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** The look's hash under shading rules revision `rules` (this build's by default), an unsigned 32-bit integer. */
export function lookHash(def: HashableLook, rules: number = SHADING_RULES_REVISION): number {
  if (!(Number.isInteger(rules) && rules >= 1 && rules <= 0xffffffff)) throw new RangeError(`shading rules revision must be an integer of at least 1: ${rules}`);
  let hash = FNV_OFFSET;
  const byte = (b: number): void => {
    hash = Math.imul(hash ^ (b & 0xff), FNV_PRIME) >>> 0;
  };
  const u32 = (v: number): void => {
    byte(v);
    byte(v >>> 8);
    byte(v >>> 16);
    byte(v >>> 24);
  };
  const text = (s: string): void => {
    for (let i = 0; i < s.length; i++) {
      const unit = s.charCodeAt(i);
      byte(unit);
      byte(unit >>> 8);
    }
    byte(0);
    byte(0);
  };
  const bits = new DataView(new ArrayBuffer(4));
  const float32 = (v: number): void => {
    bits.setFloat32(0, v, true);
    u32(bits.getUint32(0, true));
  };

  if (rules >= 2) u32(rules);
  text(def.id);
  for (const key of Object.keys(def.params).sort()) {
    const value = def.params[key];
    text(key);
    if (typeof value === 'number') {
      byte(0);
      u32(1);
      float32(value);
    } else {
      byte(1);
      u32(value.length);
      for (const n of value) float32(n);
    }
  }
  return hash >>> 0;
}
