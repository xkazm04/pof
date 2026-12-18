/** u32: low 20 bits slot index, high 12 bits generation. 0 is never a live handle. */
export type Handle = number;
export const INVALID_HANDLE = 0;

const INDEX_BITS = 20;
const INDEX_MASK = 0xfffff;
const MAX_GENERATION = 0xfff;

export interface HandlePool {
  /** INVALID_HANDLE when no slot is free. */
  alloc(): Handle;
  /** false for a stale or invalid handle. */
  free(h: Handle): boolean;
  isLive(h: Handle): boolean;
  /** Slot index, or -1 when not live. */
  indexOf(h: Handle): number;
  liveCount(): number;
}

/** Slot indices run 0..capacity-1; generations start at 1 so no live handle is 0. */
export function createHandlePool(capacity: number): HandlePool {
  if (!Number.isInteger(capacity) || capacity < 0 || capacity > INDEX_MASK) {
    throw new RangeError(`handle pool capacity must be an integer in 0..${INDEX_MASK}`);
  }
  const generation = new Uint16Array(capacity); // generation of the slot's current or next handle
  const live = new Uint8Array(capacity);
  const freed: number[] = []; // slots released and still usable, reused LIFO
  let fresh = 0; // next never-used slot
  let liveCount = 0;

  const slotOf = (h: Handle): number => {
    if (!Number.isInteger(h) || h <= 0 || h > 0xffffffff) return -1;
    const i = h & INDEX_MASK;
    if (i >= capacity || !live[i] || generation[i] !== h >>> INDEX_BITS) return -1;
    return i;
  };

  return {
    alloc() {
      let i: number;
      if (freed.length > 0) i = freed.pop() as number;
      else if (fresh < capacity) {
        i = fresh++;
        generation[i] = 1;
      } else return INVALID_HANDLE;
      live[i] = 1;
      liveCount++;
      return ((generation[i] << INDEX_BITS) | i) >>> 0;
    },
    free(h) {
      const i = slotOf(h);
      if (i < 0) return false;
      live[i] = 0;
      liveCount--;
      // A slot whose generation is spent is retired, never wrapped, so an old handle can not come back to life.
      if (generation[i] < MAX_GENERATION) {
        generation[i]++;
        freed.push(i);
      }
      return true;
    },
    isLive: (h) => slotOf(h) >= 0,
    indexOf: slotOf,
    liveCount: () => liveCount,
  };
}
