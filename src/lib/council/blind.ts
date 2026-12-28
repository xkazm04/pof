/**
 * Taking the makers out of a text (a CLI's error, mostly) while a run is blind: "Opus is overloaded" beside option A
 * names A's maker as surely as a label would. Pure, so the runner and the Studio hide the same words.
 */
import { COUNCIL_PRESETS } from '@/lib/council/presets';
import type { Seat } from '@/lib/council/types';

/** Words that name a CLI or its maker, whichever model a seat runs. */
const MAKERS = ['claude', 'codex', 'anthropic', 'openai', 'chatgpt', 'gpt'];
type Named = Pick<Seat, 'model' | 'label'>;

/** The words of a model's id that name it: `claude-fable-5-2` gives claude and fable. */
const namesIn = (s: Named): string[] => s.model.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2);

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** `text` with every model id, label and maker word of these seats (and of the known presets) as `<seat>`. */
export function withoutMakers(text: string, seats: readonly Named[]): string {
  const known: Named[] = [...seats, ...COUNCIL_PRESETS.flatMap((p) => p.seats)];
  const whole = [...new Set(known.flatMap((s) => [s.model, s.label]).filter(Boolean))].sort((a, b) => b.length - a.length);
  const words = [...new Set([...MAKERS, ...known.flatMap(namesIn)])];
  return text
    .replace(new RegExp(`(?<![a-z0-9])(?:${whole.map(escaped).join('|')})(?![a-z0-9])`, 'gi'), '<seat>')
    // A version behind the word goes with it: "Opus 5.5" is one maker, "5.5" alone still tells two seats apart.
    .replace(new RegExp(`\\b(?:${words.join('|')})\\b(?:[ -]?\\d+(?:[.-]\\d+)*)?`, 'gi'), '<seat>');
}
