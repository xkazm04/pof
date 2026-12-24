/**
 * What lights on the board for a selection (pure; port of `lore.js` `marks`/`preview`): the selected row, the rows
 * and strips it relates to, the column of a selected event or stretch, and the lens of a named hole.
 */
import type { Board, Row } from '@/lib/floor/lore/model';
import type { RowMark } from './LoreRow';
import type { Sel } from './select';
import { norm } from '@/lib/floor/lore/words';

export interface BoardMarks {
  rows: Map<number, RowMark>;
  lensing: boolean;
  csel: Set<number>;
  lit: Set<number>;
  rel: Set<number>;
  found: Set<number>;
  actOn: string | null;
}

/** Everything a row names, as row keys. */
export function related(b: Board, r: Row): string[] {
  switch (r.sec) {
    case 'cast': return [...r.raw.mentions.places.map((x) => `place:${x}`), ...r.raw.mentions.threads.map((x) => `thread:${x}`), ...(r.raw.faction ? [`faction:${r.raw.faction}`] : [])];
    case 'places': return [...r.raw.mentions.characters.map((x) => `cast:${x}`), ...r.raw.factions.map((x) => `faction:${x}`)];
    case 'threads': return r.raw.characters.map((x) => `cast:${x}`);
    case 'factions': return [...r.raw.members.map((x) => `cast:${x}`), ...r.raw.territory.map((x) => `place:${x}`)];
  }
}

export function boardMarks(b: Board, sel: Sel | null, preview: string | null, qn: string): BoardMarks {
  const m: BoardMarks = { rows: new Map(), lensing: false, csel: new Set(), lit: new Set(), rel: new Set(), found: new Set(), actOn: null };
  const lens = (id: string) => {
    const hr = b.holeRows.get(id);
    m.lensing = !!hr?.rows.length;
    hr?.rows.forEach((n) => m.rows.set(n, 'lit'));
    hr?.evs.forEach((i) => m.lit.add(i));
  };
  if (sel?.t === 'row') {
    const r = b.rows[sel.n];
    if (r) {
      for (const k of related(b, r)) { const o = b.byKey.get(k); if (o && o.n !== r.n) m.rows.set(o.n, 'rel'); }
      m.rows.set(r.n, 'sel');
      r.ev.forEach((i) => m.rel.add(i));
      if (sel.i != null) m.csel.add(sel.i);
    }
  } else if (sel?.t === 'ev') {
    m.csel.add(sel.i);
    (b.evRows[sel.i] ?? []).forEach((n) => m.rows.set(n, 'rel'));
  } else if (sel?.t === 'hole') {
    lens(sel.id);
  } else if (sel?.t === 'act') {
    (b.run[sel.act]?.ix ?? []).forEach((i) => m.csel.add(i));
    m.actOn = sel.act;
  }
  if (preview && sel?.t !== 'hole') lens(preview);
  if (qn) b.ev.forEach((t, i) => { if (norm(t.label).includes(qn)) m.found.add(i); });
  return m;
}

/** The measured holes in board order (header strips, then each row's missing facets and missing payoffs). */
export function holeCount(b: Board, rows: readonly Row[]): number {
  let n = b.ev.filter((t) => t.state === 'missing').length;
  for (const r of rows) {
    if (r.sec === 'threads') n += (r.f.setup.state === 'missing' ? 1 : 0) + (r.f.payoff.tl === 'missing' ? 1 : 0);
    else n += r.miss;
  }
  return n;
}
