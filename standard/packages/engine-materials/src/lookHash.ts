/**
 * The hash of a look: FNV-1a, 32 bit, over a canonical encoding of its id and parameters. The frame names the look
 * by id and hash, and an executor compiled for another definition refuses the frame instead of drawing with it.
 *
 * The encoding, byte by byte:
 *  1. the id: each UTF-16 code unit as two bytes, low byte first, then two zero bytes;
 *  2. for each parameter key in ascending code-unit order: the key, written like the id; one tag byte (0 for a
 *     number, 1 for a list); the count of numbers as a little-endian u32 (1 for a number); then each number as a
 *     little-endian float32.
 * Float32 because that is what a shader uniform holds: two definitions that differ only below float32 precision
 * shade the same and hash the same. The order the keys were written in does not matter.
 */

/** Anything with an id and a flat record of numbers and lists of numbers. Both looks are this. */
export interface HashableLook {
  readonly id: string;
  readonly params: Readonly<Record<string, number | readonly number[]>>;
}

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** The look's hash, an unsigned 32-bit integer. */
export function lookHash(def: HashableLook): number {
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
