import { stampLoreEntries } from '@/lib/game-status/nodeTimes';
/**
 * Server-only: the agent's lore write. Same rules as the other writes (`writes.ts`): checked first, one transaction,
 * one history line, the same document again changes nothing. Poof counts the document itself (`loreCounts.ts`).
 */
import { isDeepStrictEqual } from 'node:util';
import { LoreSchema, LoreWriteSchema, runParse, type Lore, type LoreWrite } from '@pof-std/contracts';
import { byOf, refuse, run, type WriteOpts, type WriteResult } from './writes';
import { floorDocRow, writeDoc, type FloorWriteResult } from './floorWrites';
import { countLore } from './loreCounts';
import { loreFaults, loreLinksNotFound, loreRefusal, loreShapeRefusal, type LoreFault } from './loreChecks';

export interface LoreWriteResult extends FloorWriteResult {
  /** Said when figures were sent that the rows do not give. */
  note?: string;
  /** References that lead nowhere in the document; kept as written. */
  linksNotFound?: string[];
}

type Body = Record<string, unknown>;
const isObj = (v: unknown): v is Body => !!v && typeof v === 'object' && !Array.isArray(v);
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const LINKS_SHOWN = 20;

/** The document without the figures Poof works out, and what was sent in their place. */
export function withoutFigures(body: Body): { rows: Body; sent: { counts?: unknown; scores: [string, string, unknown][] } } {
  const rows: Body = { ...body };
  const sent: { counts?: unknown; scores: [string, string, unknown][] } = { scores: [] };
  if (rows.counts !== undefined) sent.counts = rows.counts;
  delete rows.counts;
  for (const section of ['characters', 'places']) {
    const list = rows[section];
    if (!Array.isArray(list)) continue;
    rows[section] = list.map((e) => {
      if (!isObj(e) || e.score === undefined) return e;
      const { score, ...rest } = e;
      sent.scores.push([section, String(rest.id), score]);
      return rest;
    });
  }
  return { rows, sent };
}

export function figuresNote(lore: Lore, sent: ReturnType<typeof withoutFigures>['sent']): string | undefined {
  const off: string[] = [];
  if (sent.counts !== undefined && !isDeepStrictEqual(sent.counts, lore.counts)) off.push('counts');
  const wrong = sent.scores.filter(([section, id, score]) => {
    const mine = lore[section as 'characters' | 'places'].find((e) => e.id === id)?.score;
    return !isDeepStrictEqual(score, mine);
  }).length;
  if (wrong) off.push(plural(wrong, 'score'));
  return off.length ? `Poof counts the lore itself. The ${off.join(' and ')} you sent did not match the rows and ${off.length === 1 && off[0] === '1 score' ? 'was' : 'were'} not used.` : undefined;
}

/** Shape and rules of a whole document, then its figures. Refuses in words; `forgive` names the faults that do not refuse. */
export function checkedLore(rows: Body, forgive: (fault: LoreFault) => boolean = () => false): { lore: Lore; write: LoreWrite; links: string[] } {
  const parsed = runParse(LoreWriteSchema, rows);
  if (!parsed.ok) return refuse(loreShapeRefusal(rows, parsed.issues));
  const why = loreRefusal(loreFaults(parsed.value).filter((f) => !forgive(f)));
  if (why) refuse(why);
  const lost = loreLinksNotFound(parsed.value);
  const links = lost.length > LINKS_SHOWN ? [...lost.slice(0, LINKS_SHOWN), `and ${lost.length - LINKS_SHOWN} more`] : lost;
  return { lore: countLore(parsed.value), write: parsed.value, links };
}

export const answerExtras = (note: string | undefined, links: string[]) => ({ ...(note ? { note } : {}), ...(links.length ? { linksNotFound: links } : {}) });

export function setLore(gameId: string, input: Body, opts: WriteOpts = {}): WriteResult<LoreWriteResult> {
  return run<LoreWriteResult>(gameId, opts, (db, at) => {
    if (!isObj(input)) refuse('body must be an object');
    const who = byOf(input.by);
    const body: Body = { ...input };
    delete body.by;
    const { rows, sent } = withoutFigures(body);
    const { lore, links } = checkedLore(rows);
    if (lore.game !== undefined && lore.game !== gameId) refuse(`game is "${lore.game}" but the door names ${gameId}`);
    const c = lore.counts;
    const old = floorDocRow(db, 'lore', gameId);
    const done = writeDoc(db, 'lore', gameId, lore, who, at, {
      kind: 'lore-set',
      what: `Lore set: ${plural(c.characters.total, 'character')}, ${plural(c.places.total, 'place')}, ${plural(c.timeline.total, 'event')}, ${plural(c.gaps.total, 'hole')}`,
    });
    if (done.changed) {
      let previous: unknown;
      try { previous = old && JSON.parse(old.body_json); } catch { /* A full replacement also repairs unreadable lore. */ }
      const parsed = LoreSchema.safeParse(previous);
      stampLoreEntries(db, gameId, at, lore, parsed.success ? parsed.data : undefined, old?.updated_at);
    }
    return { ...done, value: { ...done.value, ...answerExtras(figuresNote(lore, sent), links) } };
  });
}
