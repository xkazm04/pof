/**
 * The request a person can hand to their agent for one hole or one unfinished row: what is open, where the documents
 * say so, and that the lore must be written again after. Plain text for the clipboard; nothing is sent from here.
 */
import type { LoreEvidence } from '@pof-std/contracts';
import type { Board, Row } from './model';
import { SECS } from './model';
import { facetLong } from './words';

const cited = (xs: readonly LoreEvidence[]) => xs.slice(0, 4).map((x) => `- ${x.source}${x.excerpt ? `: "${x.excerpt}"` : ''}`);
const CLOSE = 'When it is written, read the story documents again and write the game\u2019s lore with setLore, so the board shows it. Cite a file and line for everything you mark as written.';

const TODO: Readonly<Record<string, string>> = {
  'open-decision': 'Lay out the options with what each one changes, and ask me to decide. Do not decide it yourself.',
  unwritten: 'Draft it in the story document it belongs to, as a proposal I can approve.',
  conflict: 'Show me the two statements side by side and propose which one to keep.',
  stale: 'Propose the correction to the document that is out of date.',
  unapproved: 'Show me each one with what it changes, so I can approve or send it back.',
  unmeasured: 'Propose the document or the template slot that should carry it, and draft the first entries.',
  'measured-missing': 'Draft it in the document it belongs to, as a proposal I can approve.',
};

export function askForHole(b: Board, id: string, gameId: string): string {
  const x = b.lore.gaps.find((g) => g.id === id);
  if (!x) return '';
  return [`Our game ${gameId} has an open hole in its story: ${x.title}.`, '', ...(x.evidence.length ? ['Where the documents say so:', ...cited(x.evidence), ''] : []), TODO[x.kind] ?? TODO.unwritten, CLOSE].join('\n');
}

/** There is something to ask for: a started or missing cell, or a hole about it. A cell no document has a place for is not one. */
export const askable = (b: Board, r: Row): boolean => r.miss + r.part > 0 || [...b.holeRows.values()].some((h) => h.rows.includes(r.n));

export function askForRow(b: Board, r: Row, gameId: string): string {
  const one = SECS.find((s) => s.id === r.sec)?.one ?? 'entry';
  const open = r.keys.filter((k) => r.f[k].state && r.f[k].state !== 'done');
  const holes = b.lore.gaps.filter((g) => b.holeRows.get(g.id)?.rows.includes(r.n));
  if (!open.length && !holes.length) return '';
  const word = { missing: 'missing', partial: 'started', unknown: 'not in any document', done: 'written' } as const;
  return [
    `In our game ${gameId}, the ${one} "${'label' in r.raw ? r.raw.label : r.raw.name}" ${open.length ? 'is not fully written:' : 'is written, and something about it is still open.'}`,
    ...open.map((k) => `- ${facetLong(k)}: ${word[r.f[k].state ?? 'unknown']}${r.f[k].note ? ` (${r.f[k].note})` : ''}`), '',
    ...(open.length ? [TODO.unwritten] : []),
    // A hole keeps its own rule: a request to draft must not have the agent settle what waits for a decision.
    ...(holes.length ? ['Also open about it:', ...holes.map((g) => `- ${g.title}: ${TODO[g.kind] ?? TODO.unwritten}`), ''] : []),
    CLOSE,
  ].join('\n');
}

/** The request that fills an empty lore room. */
export function askForLore(gameId: string): string {
  return [
    `Read our game's story documents (pitch, quests, character and place notes, dialogue) and write the lore of ${gameId} for the Floor Plan.`, '',
    'List every character, place, faction, story thread and story event in order. For each, say what is written, started, missing or unknown. Quote the document for everything written, and never mark something missing when no document has a place for it: that is unknown. Name the holes you find.', '',
    `Then write it with poof_status_write { gameId: "${gameId}", op: "setLore", lore: <pof.lore/1 document> }.`,
  ].join('\n');
}
