/**
 * A design decision's stored words as a reader sees them. The Studio appends its own bookkeeping to an answer
 * ("... - owner note: <words> (picked in Decision Studio: play.loop round 2 C)", or "... (kept 3 in Decision Studio:
 * play.loop)" for a kept set): the page shows the ruling, the owner's note and the pick as three things. Decision ids inside free text read as the decision's name. Pure; shared
 * by the read model and the rooms, so a card and its page cannot word one ruling two ways.
 */
import { DEFAULT_DIMENSIONS } from '@pof-std/contracts/dimensionSet';

export interface Ruling {
  text: string;
  /** What the owner added when they picked. */
  note?: string;
  pick?: { round: number; label: string };
  /** How many options the owner kept, when a question ended with several. */
  kept?: number;
}

const PICK = /\s*\(picked in Decision Studio: [\w.]+ round (\d+) ([^)\s]+)\)\s*$/i;
const KEPT = /\s*\(kept (\d+) in Decision Studio: [\w.]+\)\s*$/i;
const NOTE = /\s+- owner note: ([\s\S]+)$/i;
const NAMES = new Map(DEFAULT_DIMENSIONS.dimensions.map((d) => [d.id, d.label]));
const IDS = /\b(?:vision|play|story|systems|look|tech|ship|rights)\.[a-z][A-Za-z]+\b/g;

/** Free text for a reader: code ticks and ASCII arrows go, decision ids read as their names (`vision.audience picked B` -> `\u201CAudience\u201D picked B`). */
export function plainIds(text: string): string {
  return text.replace(/`/g, '').replace(/ -> /g, ' \u2192 ').replace(IDS, (id) => (NAMES.has(id) ? `\u201C${NAMES.get(id)}\u201D` : id));
}

export function parseRuling(raw: string): Ruling {
  let text = raw.trim();
  const out: Ruling = { text };
  const pick = PICK.exec(text);
  if (pick) {
    out.pick = { round: Number(pick[1]), label: pick[2] };
    text = text.slice(0, pick.index).trim();
  }
  const kept = KEPT.exec(text);
  if (kept) {
    out.kept = Number(kept[1]);
    text = text.slice(0, kept.index).trim();
  }
  const note = NOTE.exec(text);
  if (note) {
    out.note = note[1].trim();
    text = text.slice(0, note.index).trim();
  }
  // An answer that is only bookkeeping keeps its words.
  out.text = plainIds(text || raw.trim());
  return out;
}

/** Where a decision's words came from, in plain words; undefined when nothing is recorded. */
export function originWords(source: string | undefined): string | undefined {
  if (!source) return undefined;
  const s = source.trim();
  if (s === 'ui') return 'Answered in Poof';
  if (s === 'chat') return 'Said in a chat with the agent';
  const studio = /^studio:([\w.]+)$/.exec(s);
  if (studio) return `Follows the Studio round on \u201C${NAMES.get(studio[1]) ?? studio[1]}\u201D`;
  return 'Read from the game\u2019s own documents';
}
