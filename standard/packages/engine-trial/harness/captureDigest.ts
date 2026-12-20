/**
 * Digests of an executor's captures, so two runs can be shown to have drawn the same bytes without carrying the
 * buffers out of the page (an unlit frame must draw exactly what it drew before an executor learned to light: phase 3
 * Task 10, ruling 2). FNV-1a, 32 bit, over each of a capture's three buffers: 96 bits a capture. The game frame is an
 * opaque origin, where `crypto.subtle` is not promised, so the digest is plain arithmetic. Pure.
 */
import type { Capture, Executor } from '@pof-std/engine-render3d';

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** FNV-1a, 32 bit, of the bytes behind a typed array, as eight hex digits. */
export function fnv1a(data: ArrayBufferView): string {
  const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  let hash = FNV_OFFSET;
  for (let i = 0; i < bytes.length; i++) hash = Math.imul(hash ^ bytes[i], FNV_PRIME) >>> 0;
  return hash.toString(16).padStart(8, '0');
}

/** One line for a capture: its size, then the digests of its colour, its entity ids and its depth. */
export function captureDigest(c: Capture): string {
  return `${c.width}x${c.height} colour ${fnv1a(c.color)} ids ${fnv1a(c.entityIds)} depth ${fnv1a(c.depth)}`;
}

/**
 * `ex`, with every capture's digest pushed to `out` as `frame <n>: <digest>`, in the order the captures resolved. The
 * executor is otherwise untouched: its methods are closures, so the copy calls the same object.
 */
export function digesting(ex: Executor, out: string[]): Executor {
  return {
    ...ex,
    capture: async (f) => {
      const c = await ex.capture(f);
      out.push(`frame ${f.frame}: ${captureDigest(c)}`);
      return c;
    },
  };
}
