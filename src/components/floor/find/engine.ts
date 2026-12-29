/**
 * Find's index of one game: every word once, each with the records that hold it and where (name, id, fields, long
 * text, place). A keystroke scans the few thousand distinct words, never the records, so it stays under a frame at
 * 64,760 rows (measured in `find/scale.test.ts`). Records are added a few at a time while the page stays live.
 */
import type { DocText, FindDoc } from './docs';
import { bitCount, distance, letters, norm, slack } from './text';
import type { Filter, Query } from './query';
import { normalizeState } from '@/lib/floor/states';

/** Where a word sits in a document. `JOINED` is the name without its spaces: "longsword" finds "Long Sword". */
const FIRST = 0, NAME = 1, JOINED = 2, ID = 3, FIELD = 4, LONG = 5, PLACE = 6;
/** Points per place, by how the typed word meets the stored one. */
const EXACT = [100, 86, 96, 26, 24, 12, 6], STARTS = [68, 50, 60, 20, 16, 8, 4], HOLDS = [36, 32, 0, 0, 10, 3, 0], CLOSE = [42, 34, 30, 0, 8, 2, 0];

export interface SearchHits {
  /** Document numbers, best first. */
  order: Int32Array;
  /** By document number; the index reuses it, so read it before the next search. */
  score: Float32Array;
  /** What a misspelt word was read as ("rivit" -> "rivet"). */
  read: ReadonlyMap<string, string>;
}
export interface SearchPlace { gameId: string; room?: string }

export class GameIndex {
  readonly docs: FindDoc[] = [];
  /** The rooms among them, in the plan's order. */
  readonly areas: FindDoc[] = [];
  /** The name of each document, normalised. */
  private readonly names: string[] = [];
  private readonly words: string[] = [];
  private readonly wordId = new Map<string, number>();
  private readonly masks: number[] = [];
  private readonly held: number[][] = [];
  private readonly last: number[] = [];
  /** Words of the strings many records share (room, game, rarity), split once. */
  private readonly split = new Map<string, readonly number[]>();
  private total = new Float32Array(0);
  private best = new Int16Array(0);
  private met = new Uint8Array(0);

  constructor(readonly gameId: string) {}

  private word(w: string): number {
    let id = this.wordId.get(w);
    if (id === undefined) {
      id = this.words.length;
      this.wordId.set(w, id);
      this.words.push(w);
      this.masks.push(letters(w));
      this.held.push([]);
      this.last.push(-1);
    }
    return id;
  }
  private hold(id: number, doc: number, place: number): void {
    if (this.last[id] === doc) return; // the best place is added first
    this.last[id] = doc;
    this.held[id].push(doc * 8 + place);
  }
  private shared(text: string): readonly number[] {
    let ids = this.split.get(text);
    if (!ids) {
      ids = norm(text).split(' ').filter(Boolean).map((w) => this.word(w));
      this.split.set(text, ids);
    }
    return ids;
  }

  readonly add = (d: FindDoc, t: DocText): void => {
    const n = this.docs.length;
    this.docs.push(d);
    if (d.kind === 'area') this.areas.push(d);
    const name = norm(d.name);
    this.names.push(name);
    const parts = name.split(' ');
    for (let i = 0; i < parts.length; i++) if (parts[i]) this.hold(this.word(parts[i]), n, i ? NAME : FIRST);
    if (parts.length > 1 && parts.length < 5) this.hold(this.word(parts.join('')), n, JOINED);
    for (const w of norm(d.id).split(' ')) if (w) this.hold(this.word(w), n, ID);
    for (const id of this.shared(d.type)) this.hold(id, n, FIELD);
    for (const f of t.fields ?? []) for (const id of this.shared(f)) this.hold(id, n, FIELD);
    if (t.tail) for (const w of norm(t.tail).split(' ')) if (w) this.hold(this.word(w), n, LONG);
    for (const p of t.path) for (const id of this.shared(p)) this.hold(id, n, PLACE);
  };

  /** Forgets the documents from number `n` on (the last ones added), so they can be added anew. */
  truncate(n: number): void {
    if (n >= this.docs.length) return;
    this.docs.length = n;
    this.names.length = n;
    for (let id = 0; id < this.held.length; id++) {
      const list = this.held[id];
      while (list.length && list[list.length - 1] >>> 3 >= n) list.pop();
      if (this.last[id] >= n) this.last[id] = list.length ? list[list.length - 1] >>> 3 : -1;
    }
  }

  /** Adds one typed word's points to every record that holds it; the records still in the running afterwards. */
  private pass(w: string, k: number, loose: boolean, read: Map<string, string>, short: boolean): number[] {
    const { words, held, best, met, total } = this;
    const touched: number[] = [];
    const take = (id: number, points: readonly number[]) => {
      const list = held[id];
      for (let i = 0; i < list.length; i++) {
        const p = list[i], d = p >>> 3, v = points[p & 7];
        if (!v || met[d] !== k) continue;
        if (!best[d]) touched.push(d);
        if (v > best[d]) best[d] = v;
      }
    };
    let found = false;
    const mask = letters(w), masks = this.masks;
    for (let id = 0; id < words.length; id++) {
      if (mask & ~masks[id] || !held[id].length) continue; // a letter of the typed word is not in it, or no record holds it
      const s = words[id];
      if (s === w) take(id, EXACT);
      else if (s.startsWith(w)) take(id, w.length > 1 ? STARTS : [68, 0, 0, 0, 0, 0, 0]);
      else if (w.length > 2 && s.includes(w)) take(id, HOLDS);
      else continue;
      found = true;
    }
    if (loose || !found) {
      const three = short && w.length === 3, far = three ? 1 : slack(w.length);
      let nearest = far + 2, near = '';
      const close: [number, number][] = [];
      for (let id = 0; far && id < words.length; id++) {
        const s = words[id];
        if (!held[id].length || s.length < w.length - far || bitCount(mask & ~masks[id]) > far) continue;
        const edits = distance(w, s, far, w.length > 3);
        if (edits > far) continue;
        // Of so few letters a dropped or swapped one ("irn") is the likelier slip than a wrong one ("urn").
        const by = three && mask & ~masks[id] ? edits + 0.5 : edits;
        close.push([id, by]);
        if (by < nearest || (by === nearest && Math.abs(s.length - w.length) < Math.abs(near.length - w.length))) { nearest = by; near = s; }
      }
      for (const [id, by] of close) if (by === nearest) take(id, CLOSE);
      if (near && !found) read.set(w, near);
    }
    for (const d of touched) { total[d] += best[d]; best[d] = 0; met[d] = k + 1; }
    return touched;
  }

  private run(words: readonly string[], loose: boolean, read: Map<string, string>, short = false): ArrayLike<number> {
    const n = this.docs.length;
    if (this.total.length < n) { this.total = new Float32Array(n * 2); this.best = new Int16Array(n * 2); this.met = new Uint8Array(n * 2); }
    this.total.fill(0); this.met.fill(0);
    if (!words.length) { const all = new Int32Array(n); for (let i = 0; i < n; i++) all[i] = i; return all; }
    let alive: number[] = [];
    for (let k = 0; k < words.length && (k === 0 || alive.length); k++) alive = this.pass(words[k], k, loose, read, short);
    return alive;
  }

  /** The first records of a room, for its preview. */
  inside(room: string, max: number): FindDoc[] {
    const out: FindDoc[] = [];
    for (const d of this.docs) {
      if (d.kind !== 'row' || !d.cover || (d.at.layer !== 'room' && d.at.layer !== 'item') || d.at.room !== room) continue;
      out.push(d);
      if (out.length === max) break;
    }
    return out;
  }

  /** Whether any record passes these filters; stops at the first. */
  any(filters: readonly Filter[]): boolean {
    const keep = this.tests(filters);
    return this.docs.some((d) => keep.every((t) => t(d)));
  }

  /** Every record that answers the query, best first. */
  search(q: Query, here: SearchPlace): SearchHits {
    const read = new Map<string, string>();
    let found = this.run(q.words, false, read);
    if (!found.length && q.words.length > 1) { read.clear(); found = this.run(q.words, true, read); }
    // Nothing at all: a word of three letters may then be one letter off.
    if (!found.length && q.words.some((w) => w.length === 3)) { read.clear(); found = this.run(q.words, false, read, true); }
    const keep = this.tests(q.filters);
    const phrase = q.words.join(' '), home = this.gameId === here.gameId;
    const { docs, names, total } = this;
    const ids = new Int32Array(found.length);
    let top = 0, m = 0;
    for (let i = 0; i < found.length; i++) {
      const n = found[i], d = docs[n], name = names[n];
      let ok = true;
      for (let j = 0; j < keep.length && ok; j++) ok = keep[j](d);
      if (!ok) continue;
      if (q.phrases.length && !q.phrases.every((p) => [name, norm(d.sub), norm(d.note)].some((x) => ` ${x} `.includes(` ${p} `)))) continue;
      let s = total[n];
      if (phrase) {
        if (name === phrase) s += 130; else if (name.startsWith(phrase)) s += 42; else if (s > 30 && name.includes(phrase)) s += 22;
        s += Math.max(0, 8 - name.length / 6); // of two equal matches, the shorter name is the closer one
      }
      s += d.kind === 'area' ? 9 : d.kind === 'row' ? (d.at.layer === 'item' ? 4 : 3) : 0;
      if (home) s += here.room !== undefined && d.where === here.room ? 26 : 20;
      total[n] = s;
      if (s > top) top = s;
      ids[m++] = n;
    }
    return { order: sortByScore(ids.subarray(0, m), total, top), score: total, read };
  }

  /** A filter as a test; what it compares is worked out once per room, type or table, not once per record. */
  private tests(filters: readonly Filter[]): ((d: FindDoc) => boolean)[] {
    return filters.map((f) => {
      if (f.by === 'state') {
        const { state, facet } = f;
        const yes = new Map<string | undefined, boolean>();
        const wanted = (raw: string | undefined): boolean => {
          let r = yes.get(raw);
          if (r === undefined) { const s = normalizeState(raw); r = state === 'incomplete' ? s === 'missing' || s === 'partial' : s === state; yes.set(raw, r); }
          return r;
        };
        let table: object | null = null, keys: string[] = []; // a room's records come together: its columns are worked out once
        return (d) => {
          const c = d.cover;
          if (!c) return false;
          if (c.facets !== table) { table = c.facets; keys = c.facets.filter((x) => norm(x.label).includes(facet)).map((x) => x.key); }
          for (let i = 0; i < keys.length; i++) if (wanted(c.of[keys[i]])) return true;
          return false;
        };
      }
      if (f.by === 'game') { const yes = norm(this.gameId) === f.value || (this.docs.length > 0 && norm(this.docs[0].gameTitle).includes(f.value)); return () => yes; }
      if (f.by === 'type') return remember((d) => d.type, (t) => norm(t).startsWith(f.value.replace(/s$/, '')));
      const byName = remember((d) => d.where, (w) => norm(w).startsWith(f.value));
      const byRoom = remember((d) => (d.at.layer === 'room' || d.at.layer === 'item' ? d.at.room : d.at.layer), (r) => norm(r) === f.value);
      return (d) => byName(d) || byRoom(d);
    });
  }
}

function remember(of: (d: FindDoc) => string, test: (s: string) => boolean): (d: FindDoc) => boolean {
  const seen = new Map<string, boolean>();
  return (d) => {
    const s = of(d);
    let r = seen.get(s);
    if (r === undefined) { r = test(s); seen.set(s, r); }
    return r;
  };
}

/** Best first, first-indexed first among equals, in one counting pass (a comparison sort of 64,760 is a frame alone). */
function sortByScore(ids: Int32Array, score: Float32Array, top: number): Int32Array {
  const max = Math.ceil(top), start = new Int32Array(max + 2);
  for (let i = 0; i < ids.length; i++) start[max - Math.floor(score[ids[i]]) + 1]++;
  for (let i = 1; i < start.length; i++) start[i] += start[i - 1];
  const out = new Int32Array(ids.length);
  for (let i = 0; i < ids.length; i++) out[start[max - Math.floor(score[ids[i]])]++] = ids[i];
  return out;
}
