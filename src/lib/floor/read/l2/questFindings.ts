/**
 * Pure: what the checks found, one row per cause. A line is named by its first words, a quest, character or beat by
 * its name, never by an id; findings of one cause become one row, with the first few lines quoted.
 */
import { GTAI_ARC } from '@/lib/games/gtai-quest/campaignBaseline';
import type { GuardFinding, QuestPackage } from '@/lib/games/gtai-quest/types';
import { trunc } from '../derive';
import { plainNote } from './noteWords';

/** What is wrong with a line, said of one and of several. */
const LINE_WRONG: Readonly<Record<string, readonly [string, string]>> = {
  LINE_NOT_EARNED: ['does not earn its place', 'do not earn their place'],
  VOICE_DRIFT: ['does not sound like its speaker', 'do not sound like their speakers'],
  LINE_UNUSED: ['is never played', 'are never played'],
  LINE_UNJUDGED: ['was not judged', 'were not judged'],
  LINE_NO_PURPOSE: ['says nothing it is for (funny, character or progress)', 'say nothing they are for (funny, character or progress)'],
  LINE_UNKNOWN_SPEAKER: ['is spoken by someone who is not in the quest', 'are spoken by someone who is not in the quest'],
  DUPLICATE_LINE_ID: ['shares its name with another line', 'share their names with other lines'],
};
const QUOTED = 3;
const WORDS = 6;

export interface FindingNames {
  lines: ReadonlyMap<string, string>;
  /** Quests, characters and beats by id. */
  named: ReadonlyMap<string, string>;
}

const quote = (text: string): string => {
  const words = text.trim().split(/\s+/);
  return `\u201c${words.slice(0, WORDS).join(' ')}${words.length > WORDS ? '\u2026' : ''}\u201d`;
};

export function findingNames(quest: QuestPackage, all: readonly QuestPackage[]): FindingNames {
  const named = new Map<string, string>(GTAI_ARC.flatMap((a) => a.beats.map((b) => [b.id, b.title] as const)));
  for (const q of all) for (const c of q.characters) named.set(c.id, c.name);
  for (const q of all) named.set(q.id, q.title);
  for (const b of quest.beats) named.set(b.id, b.title);
  return { lines: new Map(quest.lines.map((l) => [l.id, quote(l.text)])), named };
}

/** Whole ids only: `cop` is not found inside `cop-car`. */
const swap = (text: string, id: string, said: string): string =>
  text.replace(new RegExp(`(^|[^\\w-])${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-]|\\.\\w)`, 'g'), (_, before: string) => `${before}${said}`);

/** A message with every id it names said by name. Only the finding's own id and ids with a dash or dot: never a plain word of prose. */
function naming(message: string, ref: string | undefined, names: FindingNames): string {
  let out = message;
  if (ref && names.lines.has(ref)) out = swap(out, ref, names.lines.get(ref) as string);
  const known = [...names.named].filter(([id]) => id === ref || /[-.]/.test(id)).sort((a, b) => b[0].length - a[0].length);
  for (const [id, said] of known) out = swap(out, id, said);
  return out;
}

/** What a line finding says besides which line it is: the judge's note, or the flaw. */
const lineCause = (f: GuardFinding): string => f.message
  .replace(/^editorial \(unmeasured\): /, '').replace(/ \[[\w-]+\]$/, '').replace(f.ref ?? '', '')
  .replace(/^[\s:]+/, '').replace(/^(earned|voice fit) [\d.]+\/5 \(< [\d.]+\)(: )?/, '');

function lineRow(code: string, cause: string, ids: readonly string[], names: FindingNames): string {
  const said = [...new Set(ids.map((id) => names.lines.get(id)).filter((x): x is string => !!x))];
  const shown = said.slice(0, QUOTED).join(', ');
  const many = ids.length > 1;
  const quoted = shown ? `: ${shown}${ids.length > QUOTED ? ` and ${ids.length - QUOTED} more` : ''}` : '';
  const reused = /repeats a line quest (\S+) already ships/.exec(cause)?.[1];
  if (reused) {
    const other = names.named.get(reused) ?? reused.replace(/-/g, ' ');
    return many ? `${ids.length} lines repeat lines of ${other}${quoted}.` : `The line ${shown} repeats a line of ${other}.`;
  }
  if (code === 'EDITORIAL_TELL') {
    const flaw = cause.replace(/^line /, '');
    return many ? `${ids.length} lines, where each ${flaw.replace(/^/, 'line ')}${quoted}.` : `The line ${shown}: ${flaw}.`;
  }
  const [one, several] = LINE_WRONG[code];
  const note = cause && /^(LINE_NOT_EARNED|VOICE_DRIFT)$/.test(code) ? ` Judge: ${cause.replace(/\.$/, '')}.` : '';
  return `${many ? `${ids.length} lines ${several}${quoted}` : `The line ${shown} ${one}`}.${note}`;
}

/** The rows of one check's findings, in the order the check found them. */
export function findingRows(findings: readonly GuardFinding[], names: FindingNames): string[] {
  const groups = new Map<string, { f: GuardFinding; ids: string[] }>();
  for (const f of findings) {
    const ofLine = !!f.ref && names.lines.has(f.ref) && (f.code in LINE_WRONG || f.code === 'EDITORIAL_TELL' || f.code === 'LINE_REUSED_FROM_LEDGER');
    const key = ofLine ? `${f.code}\n${lineCause(f)}` : `${f.code}\n${f.message}`;
    const g = groups.get(key);
    if (g) { if (ofLine) g.ids.push(f.ref as string); } else groups.set(key, { f, ids: ofLine ? [f.ref as string] : [] });
  }
  return [...groups.values()].flatMap(({ f, ids }) => {
    if (ids.length) return [trunc(lineRow(f.code, lineCause(f), ids, names), 600) as string];
    const said = plainNote(naming(f.message.replace(/\s*\(unmeasured\)/g, '').replace(/ \[[\w-]+\]$/, '').replace(/autosavePoints/g, 'save points'), f.ref, names));
    return said ? [trunc(said, 600) as string] : [];
  });
}
