/**
 * The memory ledger (3D trial phase 2, Task 8): how many bytes the streamed world holds now, and whether one more resource
 * generation may start. A generation reserves its peak before anything is fetched, records what it holds by class as
 * it is fetched, decoded and uploaded, drops to its steady size when it settles, and frees everything on release.
 * The ceiling is compared with the sum of reservations, not with what is held, so a request that starts can always
 * finish. Pure bookkeeping: no I/O, no timer, no promise. Not to be confused with engine-render3d's ResourceLedger,
 * which sequences GPU batches.
 */

export type ByteClass = 'compressed' | 'scratch' | 'decoded' | 'gpu' | 'cpuRetained';
export type Bytes = Partial<Record<ByteClass, number>>;

export interface LedgerCounters {
  /** Bytes settled for content never settled before (a finer level of a known sha256 admits only the bytes above what was admitted). */
  firstAdmissionBytes: number;
  /** Bytes settled for content that had been settled before. */
  repeatedAdmissionBytes: number;
  /**
   * Memory held, not transfer: the bytes a generation's reservation held (by class: compressed, scratch, decoded) at the
   * moment it was released as 'cancelled' or 'failed' before it settled. Compressed bytes in it were downloaded; scratch
   * and decoded bytes were only memory, so the figure is not a count of bytes fetched in vain.
   */
  wastedBytes: number;
  /** Bytes settled by reservations made with `recovery: true` (re-uploads after a device loss); not counted in the two admission figures. */
  recoveryBytes: number;
  /**
   * How many times `reserve` answered undefined. The request pipeline stops starting requests at the first refusal of a
   * step, so under the runtime this counts steps (ticks) that met a refusal, not the resources that could not start.
   */
  refusedAtCeiling: number;
}

export interface LiveReservation { key: string; reserved: number; held: Bytes; settled: boolean }

export interface MemoryLedger {
  /**
   * Reserves `peakBytes` for one resource generation; undefined when it does not fit. A plain reservation fits when
   * `total() + peakBytes <= ceilingBytes - headroomBytes`. One whose `replaces` names a live, settled reservation
   * fits when the swap fits under the ceiling (`total() + peakBytes <= ceilingBytes`: the transient may use the
   * headroom, because the old generation stays until the new one settles) AND what remains once the old one is
   * released fits under the soft limit (`total() - old + steadyBytes <= ceilingBytes - headroomBytes`), so a growing
   * replacement can never eat the headroom for good. With `replaces`, `steadyBytes` is required (a non-negative safe
   * integer no larger than `peakBytes`) and binds `settle`; `replaces` naming a key that is not live or not settled
   * leaves a plain reservation (the soft limit applies). Without `replaces`, `steadyBytes` is ignored.
   */
  reserve(key: string, peakBytes: number, o?: { admission?: string; replaces?: string; steadyBytes?: number; recovery?: boolean }): Reservation | undefined;
  /** The sum of every live reservation (peak until settled, steady after). This is what the ceiling is compared with. */
  total(): number;
  /** What is actually held now, by class, over all live reservations. Never above total(). */
  held(): Record<ByteClass, number>;
  /** The largest total() ever seen. */
  peak(): number;
  live(): LiveReservation[];
  counters(): LedgerCounters;
}

export interface Reservation {
  readonly key: string;
  /** Records what this generation holds now, by class. Throws RangeError if the sum would exceed its reservation. */
  hold(now: Bytes): void;
  /** The generation is usable: its reservation drops to `steady`'s sum (never rises, and never above the `steadyBytes` a replacement promised; RangeError if it would) and the admission counters are updated. Once only; a second call throws. */
  settle(steady: Bytes): void;
  /** Ends this generation and frees its reservation. Safe to call twice (the second does nothing). */
  release(why: 'retired' | 'cancelled' | 'failed' | 'lost'): void;
}

export const BYTE_CLASSES: readonly ByteClass[] = ['compressed', 'scratch', 'decoded', 'gpu', 'cpuRetained'];
const RELEASE_REASONS = ['retired', 'cancelled', 'failed', 'lost'] as const;

const isCount = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;

/** Validates a by-class byte record and returns a copy holding only its non-zero classes, plus their sum. */
function checkBytes(b: Bytes, what: string): { bytes: Bytes; sum: number } {
  if (typeof b !== 'object' || b === null) throw new RangeError(`${what}: expected a record of byte classes`);
  const bytes: Bytes = {};
  let sum = 0;
  for (const [k, v] of Object.entries(b)) {
    if (!(BYTE_CLASSES as readonly string[]).includes(k)) throw new RangeError(`${what}: unknown byte class '${k}'`);
    if (!isCount(v)) throw new RangeError(`${what}: ${k} must be a non-negative safe integer, got ${String(v)}`);
    if (v > 0) bytes[k as ByteClass] = v;
    sum += v;
  }
  if (!Number.isSafeInteger(sum)) throw new RangeError(`${what}: the sum is not a safe integer`);
  return { bytes, sum };
}

const sumOf = (b: Bytes): number => Object.values(b).reduce((a, v) => a + (v ?? 0), 0);

interface Entry { key: string; reserved: number; held: Bytes; settled: boolean; released: boolean; admission?: string; recovery: boolean; /** What a replacement promised to settle at, at most. */ promised?: number }

export function createMemoryLedger(o: { ceilingBytes: number; headroomBytes: number }): MemoryLedger {
  if (!isCount(o.ceilingBytes) || !isCount(o.headroomBytes) || o.headroomBytes > o.ceilingBytes) {
    throw new RangeError(`ceilingBytes and headroomBytes must be non-negative safe integers with headroom <= ceiling, got ${o.ceilingBytes} and ${o.headroomBytes}`);
  }
  const live = new Map<string, Entry>();
  /** The largest steady sum ever settled per admission id. */
  const admitted = new Map<string, number>();
  const counters: LedgerCounters = { firstAdmissionBytes: 0, repeatedAdmissionBytes: 0, wastedBytes: 0, recoveryBytes: 0, refusedAtCeiling: 0 };
  let total = 0;
  let peak = 0;

  const usable = (e: Entry, method: string): void => {
    if (e.released) throw new Error(`${method} on reservation '${e.key}' after it was released`);
  };

  function reservation(e: Entry): Reservation {
    return {
      key: e.key,
      hold(now) {
        usable(e, 'hold');
        const { bytes, sum } = checkBytes(now, `hold '${e.key}'`);
        if (sum > e.reserved) throw new RangeError(`hold '${e.key}': ${sum} bytes exceed the reservation of ${e.reserved}`);
        e.held = bytes;
      },
      settle(steady) {
        usable(e, 'settle');
        if (e.settled) throw new Error(`settle on reservation '${e.key}' which is already settled`);
        const { bytes, sum } = checkBytes(steady, `settle '${e.key}'`);
        if (sum > e.reserved) throw new RangeError(`settle '${e.key}': steady ${sum} bytes exceed the reservation of ${e.reserved}`);
        if (e.promised !== undefined && sum > e.promised) throw new RangeError(`settle '${e.key}': steady ${sum} bytes exceed the ${e.promised} steadyBytes the replacement promised`);
        total -= e.reserved - sum;
        e.reserved = sum;
        e.held = bytes;
        e.settled = true;
        if (e.recovery) counters.recoveryBytes += sum;
        else if (e.admission !== undefined) {
          const before = admitted.get(e.admission) ?? 0;
          counters.firstAdmissionBytes += Math.max(0, sum - before);
          counters.repeatedAdmissionBytes += Math.min(sum, before);
          admitted.set(e.admission, Math.max(before, sum));
        }
      },
      release(why) {
        if (!(RELEASE_REASONS as readonly string[]).includes(why)) throw new RangeError(`release '${e.key}': unknown reason '${String(why)}'`);
        if (e.released) return;
        e.released = true;
        if (!e.settled && (why === 'cancelled' || why === 'failed')) counters.wastedBytes += sumOf(e.held);
        live.delete(e.key);
        total -= e.reserved;
      },
    };
  }

  return {
    reserve(key, peakBytes, opts = {}) {
      if (!isCount(peakBytes)) throw new RangeError(`reserve '${key}': peakBytes must be a non-negative safe integer, got ${peakBytes}`);
      if (live.has(key)) throw new RangeError(`reserve '${key}': the key is already live; each generation has one owner`);
      const soft = o.ceilingBytes - o.headroomBytes;
      if (opts.replaces !== undefined && (!isCount(opts.steadyBytes) || opts.steadyBytes > peakBytes)) {
        throw new RangeError(`reserve '${key}': a replacement needs steadyBytes, a non-negative safe integer no larger than peakBytes ${peakBytes}, got ${opts.steadyBytes}`);
      }
      const replaced = opts.replaces === undefined ? undefined : live.get(opts.replaces);
      // A replacement may spend the headroom during the swap (the old generation stays until the new one settles),
      // but what remains after the old one is released must fit under the soft limit, or the headroom is gone.
      const fits = replaced?.settled
        ? total + peakBytes <= o.ceilingBytes && total - replaced.reserved + (opts.steadyBytes as number) <= soft
        : total + peakBytes <= soft;
      if (!fits) {
        counters.refusedAtCeiling++;
        return undefined;
      }
      const e: Entry = { key, reserved: peakBytes, held: {}, settled: false, released: false, recovery: opts.recovery === true };
      if (opts.admission !== undefined) e.admission = opts.admission;
      if (opts.replaces !== undefined) e.promised = opts.steadyBytes;
      live.set(key, e);
      total += peakBytes;
      peak = Math.max(peak, total);
      return reservation(e);
    },
    total: () => total,
    held() {
      const out = Object.fromEntries(BYTE_CLASSES.map((c) => [c, 0])) as Record<ByteClass, number>;
      for (const e of live.values()) for (const c of BYTE_CLASSES) out[c] += e.held[c] ?? 0;
      return out;
    },
    peak: () => peak,
    live: () => [...live.values()].map((e) => ({ key: e.key, reserved: e.reserved, held: { ...e.held }, settled: e.settled })),
    counters: () => ({ ...counters }),
  };
}
