/**
 * Server-only: `changeLore`, the agent's change of SOME entries of the stored lore. It reads what is stored, merges, runs
 * the checks of `setLore` on the result, counts, and stores, in one transaction with one history line. Lore that can
 * not be read is never merged into.
 */
import { isDeepStrictEqual } from 'node:util';
import { LoreChangeSchema, LoreSchema, runParse, type Lore, type LoreChange } from '@pof-std/contracts';
import { byOf, refuse, run, type WriteOpts, type WriteResult } from './writes';
import { floorDocRow, writeDoc } from './floorWrites';
import { LORE_HELP, LORE_NOUN, LORE_SECTIONS, loreFaults, loreLinksNotFound, loreShapeRefusal } from './loreChecks';
import { stampLoreEntries } from '@/lib/game-status/nodeTimes';
import { answerExtras, checkedLore, figuresNote, withoutFigures, type LoreWriteResult } from './loreWrites';

type Body = Record<string, unknown>;
type Row = Record<string, unknown>;
const SECTIONS = [...LORE_SECTIONS, 'sources'] as const;
type Section = (typeof SECTIONS)[number];
const keyOf = (s: Section) => (s === 'sources' ? 'file' : 'id');
const isObj = (v: unknown): v is Body => !!v && typeof v === 'object' && !Array.isArray(v);

function storedLore(json: string): Lore {
  let value: unknown;
  try { value = JSON.parse(json); } catch { value = undefined; }
  const r = LoreSchema.safeParse(value);
  return r.success ? r.data : refuse('The stored lore can not be read, so nothing is merged into it. Write the whole document again with setLore.', 409);
}

/** What the call itself says twice, or says both ways. */
function contradictions(change: LoreChange): string[] {
  return SECTIONS.flatMap((s) => {
    const sent = ((change[s] ?? []) as Row[]).map((e) => String(e[keyOf(s)]));
    const gone = new Set(s === 'sources' ? [] : change.remove?.[s] ?? []);
    const noun = s === 'sources' ? 'source' : LORE_NOUN[s];
    return [
      ...sent.filter((id, i) => sent.indexOf(id) !== i).map((id) => `${noun} "${id}" is sent twice`),
      ...sent.filter((id) => gone.has(id)).map((id) => `${noun} "${id}" is both sent and removed`),
    ];
  });
}

interface Merged { rows: Row[]; added: number; changed: number; removed: number; notThere: string[] }

/** A sent entry takes the place of the stored one with its key (and of any repeat of it); a new key goes to the end. */
function mergeRows(stored: readonly Row[], sent: readonly Row[], remove: readonly string[], key: string): Merged {
  const news = new Map(sent.map((e) => [String(e[key]), e]));
  const gone = new Set(remove);
  const had = new Set(stored.map((e) => String(e[key])));
  const placed = new Set<string>();
  let changed = 0;
  const rows = stored.flatMap((e) => {
    const id = String(e[key]);
    if (gone.has(id)) return [];
    const next = news.get(id);
    if (!next) return [e];
    if (placed.has(id)) return [];
    placed.add(id);
    if (!isDeepStrictEqual(e, next)) changed += 1;
    return [next];
  });
  const added = sent.filter((e) => !had.has(String(e[key])));
  return {
    rows: [...rows, ...added], added: added.length, changed,
    removed: stored.filter((e) => gone.has(String(e[key]))).length, notThere: remove.filter((id) => !had.has(id)),
  };
}

const count = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** "Lore changed: 1 hole closed, 2 characters": holes first, then the other sections. */
function historyLine(m: Partial<Record<Section, Merged>>): string {
  const g = m.gaps;
  const parts = [
    g?.removed ? `${count(g.removed, 'hole')} closed` : '',
    g?.added ? `${count(g.added, 'hole')} added` : '',
    g?.changed ? `${count(g.changed, 'hole')} changed` : '',
    ...SECTIONS.filter((s) => s !== 'gaps').flatMap((s) => {
      const noun = s === 'sources' ? 'source' : LORE_NOUN[s];
      const t = m[s];
      return [t && t.added + t.changed ? count(t.added + t.changed, noun) : '', t?.removed ? `${count(t.removed, noun)} removed` : ''];
    }),
  ].filter(Boolean);
  return `Lore changed: ${parts.join(', ') || 'entries merged'}`;
}

export function changeLore(gameId: string, input: Body, opts: WriteOpts = {}): WriteResult<LoreWriteResult> {
  return run<LoreWriteResult>(gameId, opts, (db, at) => {
    if (!isObj(input) || !isObj(input.lore)) refuse(`changeLore takes { lore: { asOf, and the entries that change, remove? } }. ${LORE_HELP}`);
    const body = input as Body & { lore: Body };
    const who = byOf(body.by);
    const { rows: asked, sent } = withoutFigures(body.lore);
    const parsed = runParse(LoreChangeSchema, asked);
    if (!parsed.ok) return refuse(loreShapeRefusal(asked, parsed.issues));
    const change = parsed.value;
    const twice = contradictions(change);
    if (twice.length) refuse(`The lore was not saved. ${twice.slice(0, 5).join('; ')}`);
    const row = floorDocRow(db, 'lore', gameId);
    if (!row) return refuse('No lore is stored for this game yet. Write the whole document first with setLore.', 409);
    const old = storedLore(row.body_json);
    const { rows: before } = withoutFigures(old as unknown as Body);
    const next: Body = { ...before };
    const merged: Partial<Record<Section, Merged>> = {};
    for (const s of SECTIONS) {
      const remove = s === 'sources' ? [] : change.remove?.[s] ?? [];
      if (!change[s] && !remove.length) continue;
      const m = mergeRows(before[s] as Row[], (change[s] ?? []) as Row[], remove, keyOf(s));
      merged[s] = m;
      next[s] = m.rows;
    }
    const missed = Object.entries(merged).flatMap(([s, m]) => m.notThere.map((id) => `${LORE_NOUN[s as keyof typeof LORE_NOUN]} "${id}"`));
    const notThere = missed.length ? `Not there to remove: ${missed.slice(0, 5).join(', ')}${missed.length > 5 ? ` (+${missed.length - 5} more)` : ''}.` : undefined;
    const say = (lore: Lore) => [figuresNote(lore, sent), notThere].filter(Boolean).join(' ') || undefined;
    // Nothing differs apart from the date: nothing is written.
    if (isDeepStrictEqual(next, before)) return { value: { changed: false, ...answerExtras(say(old), loreLinksNotFound(old)) }, changed: false };
    next.asOf = change.asOf;
    // A fault that was stored before the checks existed, in an entry this call does not send, must not stop the change.
    const stood = new Set(loreFaults(old).map((f) => `${f.kind} ${f.say}`));
    const sentNow = (s: Section, id: string) => ((change[s] ?? []) as Row[]).some((e) => e.id === id);
    const { lore, links } = checkedLore(next, (f) => stood.has(`${f.kind} ${f.say}`) && !sentNow(f.section, f.id));
    const done = writeDoc(db, 'lore', gameId, lore, who, at, { kind: 'lore-set', what: historyLine(merged) });
    stampLoreEntries(db, gameId, at, next, before, row.updated_at);
    return { ...done, value: { ...done.value, ...answerExtras(say(lore), links) } };
  });
}
