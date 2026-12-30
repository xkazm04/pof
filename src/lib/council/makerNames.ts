/**
 * Takes the names of models and makers out of a text of a blind run (pure). An error is what the program printed, and
 * it names the model in its own way: "Claude Fable 5.2 usage limit reached", never the seat's id or label. One named
 * failure tells who made the option that is left. How an error is worded can still hint at its program; names can not.
 */
import { COUNCIL_PRESETS } from '@/lib/council/presets';
import type { Seat } from '@/lib/council/types';

/** What stands where a name stood. */
export const HIDDEN_SEAT = '<seat>';

const MAKERS = ['claude[ _-]?code', 'claude', 'codex', 'anthropic', 'openai', 'chatgpt', 'gpt', 'opus', 'sonnet', 'haiku', 'fable', 'astra', 'sol'];

/** The name words of a model id: `gpt-6.3-astra` gives `gpt` and `astra`. A new preset is covered without a new entry above. */
const nameWords = (model: string) => model.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 3);

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function hideMakers(text: string, seats: readonly Pick<Seat, 'model' | 'label'>[] = []): string {
  const known = [...seats, ...COUNCIL_PRESETS.flatMap((p) => p.seats)];
  // Whole ids and labels first, the longest of them first; a label "F" is a word of its own, not a letter of "Failed".
  const ids = [...new Set(known.flatMap((s) => [s.model, s.label]).filter(Boolean))].sort((a, b) => b.length - a.length);
  const name = `(?:${[...new Set([...MAKERS, ...known.flatMap((s) => nameWords(s.model))])].join('|')})(?![a-z])`;
  // A name takes the names and the version that follow it, so "Fable 5.2" leaves no "5.2"; "exited 1" is not a version.
  const whole = new RegExp(`(?<![a-z])${name}(?:[ -]${name}|-\\d+(?:[.-]\\d+)*| \\d+(?:\\.\\d+)+)*`, 'gi');
  return text.replace(new RegExp(`(?<![a-z0-9])(?:${ids.map(escaped).join('|')})(?![a-z0-9])`, 'gi'), HIDDEN_SEAT)
    .replace(whole, HIDDEN_SEAT).replace(/<seat>(?:-\d+)+/g, HIDDEN_SEAT).replace(/<seat>(?:[ :]+<seat>)+/g, HIDDEN_SEAT);
}
