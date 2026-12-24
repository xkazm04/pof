/**
 * How the Proof Sheet reads the text a stage carries, and how much room a stage gets (pure). The read models write
 * lore as `facet: excerpt` and a facet's checklist as `state · thing`; both become structure here, so a raw key is
 * never the first word a reader sees.
 */
import { readable } from '@/lib/floor/read/internalWords';
import { reportedCount } from '@/lib/floor/states';
import type { Stage } from '@/lib/floor/types';
import type { OpenFile } from '@/lib/floor/model/shared';
import { isGif, pictures } from './media';

const FACETS: Readonly<Record<string, string>> = {
  identity: 'Who', look: 'Look', backstory: 'Backstory', motivation: 'Wants', voice: 'Way of speaking', relationships: 'Relationships',
  secret: 'Secret', appearances: 'Appears in',
};

/** `identity: id: \`rivet\` · protagonist ...` -> { label: 'Who', text: 'Protagonist ...' }. */
export function loreFacet(raw: string): { label?: string; text: string } {
  const m = /^([a-z]+):\s+/i.exec(raw);
  const label = m ? FACETS[m[1].toLowerCase()] : undefined;
  const text = (label && m ? raw.slice(m[0].length) : raw).replace(/^id:\s*`?[\w-]+`?\s*(?:\u00b7|,|;)\s*/i, '').trim();
  // Chapter ids of a list of appearances are ids to the game, chapters to a reader.
  if (label === FACETS.appearances) return { label, text: text.replace(/\bact ?(\d)/gi, 'Act $1').replace(/^./, (x) => x.toUpperCase()) };
  return { ...(label ? { label } : {}), text: text ? text.charAt(0).toUpperCase() + text.slice(1) : raw };
}

/** `note`: why an open point is open, in words. What a finished one rests on (files, sheets) is read under Sources. */
export interface Check { state: string; label: string; note?: string; open?: OpenFile }

/** The checklist a facet stage carries (`done · Walk`), or nothing when its bullets are something else. */
export function checklistOf(t: Stage): Check[] {
  const out: Check[] = [];
  for (const b of t.bullets ?? []) {
    const m = /^(done|reported|partial|missing|proposed|todo|n\/a|unknown) \u00b7 (.+)$/.exec(b.text);
    if (!m) return [];
    // A done point with a file says so through its control; what it rests on is otherwise read under Sources.
    const note = m[1] === 'done' || m[1] === 'n/a' || /^status snapshot/.test(b.source) ? undefined : readable(b.source);
    out.push({ state: m[1], label: m[2], ...(note ? { note } : {}), ...(b.open ? { open: b.open } : {}) });
  }
  return out;
}

/** "3 of 9" for a checklist, counting only what applies; nothing without one. */
export function doneOf(checks: readonly Check[]): string | undefined {
  const n = checks.filter((c) => c.state !== 'n/a');
  return n.length ? `${n.filter((c) => c.state === 'done').length} of ${n.length}` : undefined;
}

/** What stands after a checklist's count, so reported work is never read as done; nothing when there is none. */
export function saidOf(checks: readonly Check[]): string {
  const said = reportedCount(checks.filter((c) => c.state === 'reported').length);
  return said ? `, ${said}` : '';
}

/** A stage with nothing to look at, listen to or read. */
export const isGap = (t: Stage): boolean => !t.media?.length && !t.bullets?.length && !t.text && t.key !== 'stats';

/** Width share of a stage: a wide picture gets a wide column, a gap a narrow one, so evidence gets the room. */
export function weightOf(t: Stage): number {
  const first = pictures(t)[0];
  if (t.key === 'lore') return isGap(t) ? 0.6 : (t.bullets?.length ?? 0) < 3 ? 1 : 1.18;
  if (t.key === 'stats') return 0.86;
  if (!first) return t.bullets?.length ? 0.78 : 0.6;
  if (first.type === 'audio') return 1.08;
  const ar = first.w && first.h ? first.w / first.h : 1;
  const base = Math.min(1.7, Math.max(0.9, 0.5 + ar * 0.62));
  return t.key === 'ingame' || isGif(first) ? base + 0.06 : base;
}

/** A written line: `Greeting A: "Halt."` is the line "Halt." with its cue; quotes the data carries are not doubled. */
export function spokenLine(raw: string): { cue?: string; text: string } {
  const m = raw.trim().match(/^([^":\u201C]{2,40}):\s*["\u201C]([\s\S]+)["\u201D]$/);
  if (m) return { cue: m[1], text: m[2] };
  const q = raw.trim().match(/^["\u201C]([^"\u201C\u201D]+)["\u201D]$/);
  return { text: q ? q[1] : raw };
}
