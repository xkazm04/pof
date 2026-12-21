/**
 * The plan's short wordings: a name for a tile too narrow for the full one, a count with how much of it exists, and a
 * room's steps in one line. A name is never broken inside a word; what a line cannot hold is said shorter.
 */
import { startedWords, type RoomSummary, type StepTally } from './summary';
import type { Face, Measure } from './text';

/** Authored short names, by the full one. The full name stays in the tooltip, the accessible name and the room. */
const SHORT: Readonly<Record<string, string>> = {
  'economy / progression': 'Economy', 'movement / controls': 'Controls', 'abilities / spellbook': 'Abilities', 'codex / lore': 'Lore',
  'affixes / equipment': 'Affixes', 'ai and difficulty': 'AI', 'llm involvement': 'AI cost', achievements: 'Trophies', onboarding: 'Intro',
  'crafting recipes': 'Recipes', 'player movement': 'Movement', 'status effects': 'Effects', 'character pipeline': 'Rigs', characters: 'Cast',
  'combat system': 'Combat', cutscenes: 'Scenes', currencies: 'Money', 'story acts and beats': 'Story acts', 'store and marketing art': 'Store art',
  'city districts and environments': 'Districts', 'voice lines per quest': 'Voice lines', 'music and radio': 'Music', 'hud and menus': 'HUD',
  'sfx by family': 'SFX', 'spell and hit effects': 'Effects', 'arena (storm)': 'Arena', 'arena ambience': 'Ambience', 'combat sounds': 'Sounds',
};

/** The name in full, then its authored short form, then its first part ("Heat / wanted" is "Heat"). */
export function nameOptions(label: string): string[] {
  const part = label.split(/ (?:\/|and|per|\() ?/)[0].trim();
  return [...new Set([label, SHORT[label.toLowerCase()] ?? part, part])];
}

/** The figure's words, longest first: a pipeline room says how many of its entries are started. */
export function figureUnits(s: RoomSummary): string[] {
  if (s.money) return [s.unit, 'USD'];
  const of = s.started?.of, n = s.started?.n;
  const more = of === undefined || (of === 1 && n) ? [] : [`${s.unit}, ${of === 1 || n === 0 ? 'none' : n === of ? 'all' : n} started`];
  return [...(of === 1 && !n ? [`${s.unit}, not started`] : more), s.unit, s.unit.split(' ').pop() ?? ''].filter(Boolean);
}
/** The started count on its own line, when the figure's line did not take it. */
export const startedLine = (s: RoomSummary, unit: string | undefined): string[] => (unit && /started$/.test(unit) ? [] : startedWords(s));

export interface StepWord { t: string; k: 'p' | 'b' | 'w' }
/** The steps in one line. What a check or review did not pass is the last thing to go; "not checked" goes first. */
export function stepLine(t: StepTally, w: number, face: Face, gap: number, m: Measure): StepWord[] {
  const proven = [`${t.proven} of ${t.of} steps done`, `${t.proven} of ${t.of} done`].map((x): StepWord => ({ t: x, k: 'p' }));
  const bad: StepWord[] = t.blocked ? [{ t: `${t.blocked} not passed`, k: 'b' }] : [], wait: StepWord[] = t.waiting ? [{ t: `${t.waiting} not checked`, k: 'w' }] : [];
  const lines = [...proven.map((p) => [p, ...bad, ...wait]), ...proven.map((p) => [p, ...bad]), bad.length ? bad : [proven[1]]];
  return lines.find((l) => l.reduce((x, q) => x + m(q.t, face) + gap, -gap) <= w - 1) ?? [];
}
