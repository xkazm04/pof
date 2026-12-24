/**
 * Server-only: the entries of the stored lore as a thought names them (`docs/architecture/dispatch.md`, "An entry of
 * the lore"). Everything is read from the lore document through the board the Lore room draws, so a name and what is
 * open on it read the same in both places.
 */
import type { Lore, LoreEvidence, LoreGap } from '@pof-std/contracts';
import { holeTitle } from '@/components/floor/lore/holes';
import { buildBoard, type Board } from '@/components/floor/lore/model';
import { facetLong, holeAsk, sentence } from '@/components/floor/lore/words';
import { parseLoreKey, type LoreEntryType } from '@/lib/floor/loreEntry';

export interface LoreEntry {
  type: LoreEntryType;
  id: string;
  name: string;
  /** What is missing or started, in words; for a hole, its kind in words. */
  open: string[];
  /** Up to `CITED` places of the documents that speak of it. */
  cited: LoreEvidence[];
  /** The holes about it; for a hole, the hole itself. */
  holes: { id: string; kind: LoreGap['kind']; title: string; note?: string }[];
}

const CITED = 4;
const CELL: Readonly<Record<string, string>> = { missing: 'missing', partial: 'started' };
const STORY: Readonly<Record<string, string>> = { missing: 'missing', outlined: 'outlined, not written' };

function cite(xs: readonly { source?: string; excerpt?: string }[]): LoreEvidence[] {
  const seen = new Set<string>();
  return xs.flatMap((x) => {
    if (!x.source || seen.has(x.source)) return [];
    seen.add(x.source);
    return [{ source: x.source, ...(x.excerpt ? { excerpt: x.excerpt } : {}) }];
  }).slice(0, CITED);
}

const hole = (b: Board, g: LoreGap): LoreEntry['holes'][number] =>
  ({ id: g.id, kind: g.kind, title: holeTitle(b, g), ...(g.note ? { note: g.note } : {}) });

function read(b: Board, type: LoreEntryType, id: string): Omit<LoreEntry, 'type' | 'id'> | null {
  if (type === 'hole') {
    const g = b.lore.gaps.find((x) => x.id === id);
    return g ? { name: holeTitle(b, g), open: [sentence(holeAsk(g.kind))], cited: cite(g.evidence), holes: [hole(b, g)] } : null;
  }
  const holes = (has: (at: { rows: number[]; evs: number[] }) => boolean) =>
    b.lore.gaps.filter((g) => { const at = b.holeRows.get(g.id); return !!at && has(at); }).map((g) => hole(b, g));
  if (type === 'event') {
    const i = b.ev.findIndex((t) => t.id === id);
    const t = b.ev[i];
    if (!t) return null;
    const open = [...(STORY[t.state] ? [`Scene: ${STORY[t.state]}`] : []), ...(t.open ? ['Still an open question'] : [])];
    return { name: t.label, open, cited: cite([t, ...(t.also ?? [])]), holes: holes((at) => at.evs.includes(i)) };
  }
  const row = b.byKey.get(`${type}:${id}`);
  if (!row) return null;
  const open = row.keys.flatMap((k) => (CELL[row.f[k].state ?? ''] ? [`${facetLong(k)}: ${CELL[row.f[k].state ?? '']}`] : []));
  if (row.sec === 'threads') {
    if (row.raw.flags.includes('open')) open.push('Still an open question');
    if (row.raw.flags.includes('conflict')) open.push('Two documents disagree');
  }
  const cells = row.keys.map((k) => row.f[k]);
  const said = row.sec === 'threads'
    ? [...row.raw.setup, ...row.raw.payoff, ...(row.raw.conflictWith ?? [])]
    : [...cells, ...cells.flatMap((c) => c.also ?? [])];
  return { name: row.name, open, cited: cite(said), holes: holes((at) => at.rows.includes(row.n)) };
}

/** A reader of one lore: `null` for a key that names no entry of it now. */
export function loreEntries(lore: Lore): (key: string) => LoreEntry | null {
  const b = buildBoard(lore);
  return (key) => {
    const at = parseLoreKey(key);
    const found = at && read(b, at.type, at.id);
    return found ? { ...at, ...found } : null;
  };
}
