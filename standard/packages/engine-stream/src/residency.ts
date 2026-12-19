/**
 * Residency (3D trial phase 2, Task 8): which generation of each resource exists, what state it is in, and which
 * may start, retire or must be cancelled. A resource is its sha256; a generation is one attempt to make it usable at
 * one base mip level, on one device generation. Wanting a finer level starts a new generation while the old one
 * keeps serving (no gap in drawing); wanting a coarser level starts nothing (no downgrade). The caller drives every
 * transition and owns the bytes (see memoryLedger.ts); this module does no I/O and uses no timer or promise.
 */

export type ResidencyState = 'requested' | 'reserved' | 'fetching' | 'decoding' | 'staged' | 'uploaded' | 'usable' | 'retiring' | 'released';
export interface Want { baseLevel: number; /** Lower starts first. */ priority: number }
export interface Generation { key: string; sha256: string; baseLevel: number; state: ResidencyState; generation: number; worldRevision: number; deviceGeneration: number; priority: number; readyAtTick?: number }

export interface Residency {
  /** Sets what is wanted now, keyed by sha256. Returns the sha256s newly wanted and those no longer wanted at all. Starts nothing. */
  want(wanted: ReadonlyMap<string, Want>, worldRevision: number): { added: string[]; dropped: string[] };
  /** The sha256s in use by something drawn now; they may not retire. Replaces the previous pin set. */
  pin(sha256s: Iterable<string>): void;
  /** The generation currently serving this sha256 (the usable one if any, else the newest in flight). */
  generationOf(sha256: string): Generation | undefined;
  /** Every live generation of this sha256, oldest first (two during a replacement). */
  generationsOf(sha256: string): Generation[];
  /** Moves a generation along. Returns false and changes nothing when `generation` is not that key's live generation number or its device generation is stale; throws RangeError for a transition the machine does not have. */
  advance(key: string, generation: number, to: ResidencyState, tick?: number): boolean;
  /** A usable generation exists, wanted or not: the resource can be drawn (during a finer-level replacement the old one still serves). */
  usable(sha256: string): boolean;
  /** A usable generation exists at the wanted level or finer (what "settled" means). False when the sha256 is not wanted. */
  satisfied(sha256: string): boolean;
  /**
   * Generations in state 'requested', by priority then key, at most `limit`. A stale one (see `stale`) or one from an
   * older device generation is left out: it is to be cancelled or dropped, not started. A generation the ledger
   * refuses stays 'requested' (it holds no reservation, so there is nothing to release): the caller does not advance
   * it and offers it again on a later tick.
   */
  next(limit: number): Generation[];
  /** Usable generations that may retire now: their sha256 is not wanted at all and not pinned, or a finer generation of the same sha256 is usable (the replaced one). Oldest first. */
  retirable(): Generation[];
  /** In-flight generations (requested up to uploaded) of the current device generation that are stale: not wanted any more, or superseded. The caller cancels them. Generations from an older device generation are not listed: `deviceLost()` owns them, so their reservations are released as 'lost', not 'cancelled'. */
  stale(): Generation[];
  /** After a device loss: every generation from an older device generation is dropped; returns them so the caller can release their reservations as 'lost'. Wanted resources get fresh 'requested' generations. */
  deviceLost(): Generation[];
  all(): Generation[];
}

/** The machine's only edges. Anything before usable may be released (a cancel or a failure); nothing leaves released. */
const NEXT: Readonly<Record<ResidencyState, readonly ResidencyState[]>> = {
  requested: ['reserved', 'released'],
  reserved: ['fetching', 'released'],
  fetching: ['decoding', 'released'],
  decoding: ['staged', 'released'],
  staged: ['uploaded', 'released'],
  uploaded: ['usable', 'released'],
  usable: ['retiring'],
  retiring: ['released'],
  released: [],
};
const IN_FLIGHT: ReadonlySet<ResidencyState> = new Set(['requested', 'reserved', 'fetching', 'decoding', 'staged', 'uploaded']);

/** A generation plus its creation order, which is what "oldest first" means across sha256s. */
interface Live extends Generation { seq: number }

const copy = ({ seq: _seq, ...g }: Live): Generation => g;

function checkWant(sha256: string, w: Want): void {
  if (!Number.isSafeInteger(w.baseLevel) || w.baseLevel < 0) throw new RangeError(`want ${sha256}: baseLevel must be a non-negative integer, got ${w.baseLevel}`);
  if (!Number.isFinite(w.priority)) throw new RangeError(`want ${sha256}: priority must be a finite number, got ${w.priority}`);
}

export function createResidency(o: { deviceGeneration(): number }): Residency {
  /** Live generations per sha256, oldest first. Released generations are removed. */
  const bySha = new Map<string, Live[]>();
  const byKey = new Map<string, Live>();
  /** The last generation number handed out per sha256, so keys stay unique for the life of the machine. */
  const lastNumber = new Map<string, number>();
  let wanted = new Map<string, Want>();
  let worldRevision = 0;
  let pins = new Set<string>();
  let seq = 0;

  const liveOf = (sha256: string): Live[] => bySha.get(sha256) ?? [];

  function create(sha256: string, w: Want): void {
    const generation = (lastNumber.get(sha256) ?? 0) + 1;
    lastNumber.set(sha256, generation);
    const g: Live = {
      key: `${sha256}@${w.baseLevel}#${generation}`, sha256, baseLevel: w.baseLevel, state: 'requested', generation,
      worldRevision, deviceGeneration: o.deviceGeneration(), priority: w.priority, seq: seq++,
    };
    bySha.set(sha256, [...liveOf(sha256), g]);
    byKey.set(g.key, g);
  }

  function remove(g: Live): void {
    byKey.delete(g.key);
    const rest = liveOf(g.sha256).filter((x) => x !== g);
    if (rest.length > 0) bySha.set(g.sha256, rest);
    else bySha.delete(g.sha256);
  }

  /**
   * Makes the live generations of one sha256 answer its want: a new requested generation when nothing that is not
   * retiring exists at or finer than the wanted level. Called on want, after a release and after a device loss, so a
   * wanted sha256 always has a generation working towards it (a failed one is requested again; backoff is the
   * caller's, which decides when to start what `next` offers).
   */
  function reconcile(sha256: string): void {
    const w = wanted.get(sha256);
    if (w === undefined) return;
    const serving = liveOf(sha256).filter((g) => g.state !== 'retiring');
    for (const g of serving) if (g.state === 'requested') g.priority = w.priority;
    if (serving.length === 0 || w.baseLevel < Math.min(...serving.map((g) => g.baseLevel))) create(sha256, w);
  }

  /** A newer generation at the same or a finer level, or a usable one at the same or a finer level, makes this one pointless. */
  const superseded = (g: Live): boolean => liveOf(g.sha256).some((x) => x !== g && x.state !== 'retiring' && x.baseLevel <= g.baseLevel
    && (x.state === 'usable' || x.generation > g.generation));

  const oldDevice = (g: Live): boolean => g.deviceGeneration < o.deviceGeneration();
  const isStale = (g: Live): boolean => IN_FLIGHT.has(g.state) && !oldDevice(g) && (!wanted.has(g.sha256) || superseded(g));

  const ordered = (gs: Iterable<Live>): Live[] => [...gs].sort((a, b) => a.seq - b.seq);

  return {
    want(next, revision) {
      for (const [sha256, w] of next) checkWant(sha256, w);
      const added = [...next.keys()].filter((s) => !wanted.has(s));
      const dropped = [...wanted.keys()].filter((s) => !next.has(s));
      wanted = new Map([...next].map(([s, w]) => [s, { baseLevel: w.baseLevel, priority: w.priority }]));
      worldRevision = revision;
      for (const sha256 of wanted.keys()) reconcile(sha256);
      return { added, dropped };
    },
    pin(sha256s) {
      pins = new Set(sha256s);
    },
    generationOf(sha256) {
      const gs = liveOf(sha256);
      const usable = gs.filter((g) => g.state === 'usable');
      if (usable.length > 0) return copy(usable.reduce((a, b) => (b.baseLevel < a.baseLevel ? b : a)));
      const inFlight = gs.filter((g) => IN_FLIGHT.has(g.state));
      return inFlight.length > 0 ? copy(inFlight[inFlight.length - 1]) : undefined;
    },
    generationsOf: (sha256) => liveOf(sha256).map(copy),
    advance(key, generation, to, tick) {
      const g = byKey.get(key);
      if (g === undefined || g.generation !== generation || g.deviceGeneration < o.deviceGeneration()) return false;
      if (!NEXT[g.state].includes(to)) throw new RangeError(`advance ${key}: no transition from '${g.state}' to '${String(to)}'`);
      g.state = to;
      if (to === 'usable' && tick !== undefined) g.readyAtTick = tick;
      if (to === 'released') remove(g);
      // Retiring or releasing may leave a wanted sha256 with nothing that serves it: request a fresh generation at once.
      if (to === 'released' || to === 'retiring') reconcile(g.sha256);
      return true;
    },
    usable: (sha256) => liveOf(sha256).some((g) => g.state === 'usable'),
    satisfied(sha256) {
      const w = wanted.get(sha256);
      return w !== undefined && liveOf(sha256).some((g) => g.state === 'usable' && g.baseLevel <= w.baseLevel);
    },
    next(limit) {
      if (!(limit > 0)) return [];
      return [...byKey.values()]
        .filter((g) => g.state === 'requested' && !isStale(g) && !oldDevice(g))
        .sort((a, b) => a.priority - b.priority || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
        .slice(0, Math.floor(limit))
        .map(copy);
    },
    retirable() {
      return ordered(byKey.values()).filter((g) => g.state === 'usable' && (
        (!wanted.has(g.sha256) && !pins.has(g.sha256))
        || liveOf(g.sha256).some((x) => x.state === 'usable' && x.baseLevel < g.baseLevel))).map(copy);
    },
    stale: () => ordered(byKey.values()).filter(isStale).map(copy),
    deviceLost() {
      const now = o.deviceGeneration();
      const lost = ordered(byKey.values()).filter((g) => g.deviceGeneration < now);
      for (const g of lost) remove(g);
      for (const sha256 of wanted.keys()) reconcile(sha256);
      return lost.map(copy);
    },
    all: () => ordered(byKey.values()).map(copy),
  };
}
