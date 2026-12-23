/**
 * The story group's L1 derivations (the prototype's `story.js` sections 2, 3 and 6): lines and voice per quest,
 * the economy ledger's entries, the extra columns of quests and achievements, the planned-but-unauthored note.
 * Every value is read from the room's own collections; a count no source states stays absent.
 *
 * Content rules are data-driven, not game-id branches (Q0 risk 5): a dialogue collection merges into the quests room
 * of the same game; an achievements collection whose rows carry `block`/`trigger`/`lifecycle` gets those columns.
 */
import type { EconomyItem, FloorL1, Row } from '@/lib/floor/types';
import { DECISION_STATE } from '@/lib/floor/states';
import { label, plural, shortSource } from './text';

/** Rooms that are a second view of another room: the lines of a dialogue collection live inside Quests. */
export const MERGED_ROOMS: Readonly<Record<string, string>> = { dialogue: 'quests' };

/** The room a merged room opens as, or the room itself. */
export function hostRoom(room: string, available: (r: string) => boolean): string {
  const into = MERGED_ROOMS[room];
  return into && available(into) ? into : room;
}

/** The merged guest of a host room (`quests` -> `dialogue`), if the game has one. */
export function guestOf(room: string): string | null {
  return Object.entries(MERGED_ROOMS).find(([, into]) => into === room)?.[0] ?? null;
}

/* ------------------------------------------------------------------ lines and voice */

export interface LineStats {
  n: number;
  written: number;
  voiced: number;
  /** Lines nobody could look for a recording of: never counted as not recorded. */
  unknown: number;
  cast: number;
  /** Lines a source says are voiced TEMP (stock voices), absent when no source says. */
  temp: number;
  tempSource: string;
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** TEMP voicing per quest, from a `voice-lines` collection row that says "all N voiced TEMP". */
function tempRow(voice: FloorL1 | null, quest: string): { all: boolean; source: string } | null {
  const row = voice?.rows.find((r) => r.name.includes(quest) && /voiced TEMP/i.test(str(r.subtitle)));
  return row ? { all: /^all\b/i.test(str(row.subtitle)), source: `voice-lines ${row.id}: "${str(row.subtitle)}"` } : null;
}

export function lineStats(rows: readonly Row[], voice: FloorL1 | null): LineStats | null {
  if (!rows.length) return null;
  const quests = [...new Set(rows.map((r) => str(r.quest)).filter(Boolean))];
  const temps = quests.map((q) => [q, tempRow(voice, q)] as const).filter(([, t]) => t?.all);
  const tempQuests = new Set(temps.map(([q]) => q));
  const done = (r: Row, k: string) => r.coverage[k] === 'done';
  return {
    n: rows.length,
    written: rows.filter((r) => done(r, 'written')).length,
    voiced: rows.filter((r) => done(r, 'voiced')).length,
    unknown: rows.filter((r) => r.coverage.voiced === 'unknown').length,
    cast: rows.filter((r) => done(r, 'speakerCast')).length,
    temp: rows.filter((r) => tempQuests.has(str(r.quest))).length,
    tempSource: temps.map(([, t]) => t?.source ?? '').join('; '),
  };
}

/** The lines of a quest row (all its beats) or of a quest-beat row. */
export function rowLines(dialogue: FloorL1 | null, voice: FloorL1 | null, r: Row): LineStats | null {
  const rows = dialogue?.rows ?? [];
  if (!rows.length) return null;
  if (r.kind === 'quest') {
    const q = r.id.replace(/^quest:/, '');
    return lineStats(rows.filter((x) => x.quest === q), voice);
  }
  if (r.kind === 'quest-beat') return lineStats(rows.filter((x) => x.quest === r.quest && x.beat === r.name), voice);
  return null;
}

/* ------------------------------------------------------------------ economy */

export interface LedgerItem {
  item: EconomyItem;
  /** The L1 row behind it (absent for a decision card). */
  row?: Row;
  /** Shown under the name: the decision key, or mode/category and the decision it is read from. */
  sub: string;
  src: string;
}

export function ledgerItems(c: FloorL1): LedgerItem[] {
  const items = c.economy ?? [];
  const decName = (k: string | undefined) => items.find((x) => x.kind === 'decision' && x.decision === k)?.name ?? k ?? '';
  return items.map((item) => {
    const row = item.kind === 'decision' ? undefined : c.rows.find((r) => r.id === item.rowId);
    const basis = str(row?.basis);
    const sub = item.kind === 'decision'
      ? item.decision ?? ''
      : [str(row?.mode) || str(row?.category), basis === 'derived' && item.decision ? `from \u201C${decName(item.decision)}\u201D` : ''].filter(Boolean).join(' \u00B7 ');
    const valueSource = str(row?.valueSource);
    const src = valueSource ? shortSource(valueSource) : item.source ? shortSource(item.source) : 'simulator flows';
    return { item, row, sub, src };
  });
}

const stateWord = (st: string | undefined): string => ((DECISION_STATE as Readonly<Record<string, { word: string }>>)[st ?? '']?.word ?? label(st ?? 'unknown')).toLowerCase();

/**
 * The economy mast's three figures (decisions and their states, items read from them, items with a stated value). A
 * room of simulator flows alone has none: its one count stands under the title and in the list.
 */
export function economyKpis(items: readonly LedgerItem[]): { value: string; of?: string; label: string }[] {
  const dec = items.filter((x) => x.item.kind === 'decision');
  const rest = items.filter((x) => x.item.kind !== 'decision');
  if (rest.length === items.length && !rest.some((x) => str(x.row?.basis) === 'derived')) return [];
  const valued = rest.filter((x) => x.item.value !== undefined).length;
  const out: { value: string; of?: string; label: string }[] = [];
  if (dec.length) out.push({ value: String(dec.length), label: `${plural(dec.length, 'decision', 'decisions')} \u00B7 ${[...new Set(dec.map((x) => stateWord(x.item.state)))].join(', ')}` });
  if (rest.length) {
    out.push({ value: String(rest.length), label: rest.some((x) => str(x.row?.basis) === 'derived') ? `${plural(rest.length, 'item', 'items')} read from them` : plural(rest.length, 'flow', 'flows') });
    out.push({ value: String(valued), of: `/${rest.length}`, label: 'with a stated value' });
  }
  return out;
}

/* ------------------------------------------------------------------ extra columns and the planned row */

export type ExtraColumn = 'lines' | 'block' | 'trigger' | 'lifecycle';

/** The extra short columns a collection carries (before the facets unless `lines`). */
export function extraColumns(c: FloorL1, hasDialogue: boolean): ExtraColumn[] {
  if (c.node === 'quests' && hasDialogue) return ['lines'];
  if (c.node !== 'achievements') return [];
  const has = (k: string) => c.rows.some((r) => r[k] !== undefined);
  const out: ExtraColumn[] = [];
  if (has('block')) out.push('block');
  if (has('trigger')) out.push('trigger');
  if (!out.length && has('lifecycle')) out.push('lifecycle');
  return out;
}

/** A fact that counts what the set plans in all (achievements: "30-38 planned"), with the decision it cites. */
export function plannedFact(c: FloorL1): { value: string; decision?: string; source: string } | null {
  const f = (c.facts ?? []).find((x) => /planned/.test(x.label));
  if (!f || f.value === undefined) return null;
  const decision = /decision ([\w.]+)/.exec(f.label)?.[1];
  return { value: String(f.value), source: f.source, ...(decision ? { decision } : {}) };
}

