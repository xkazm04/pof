/**
 * The plan's short wordings: a name for a tile too narrow for the full one, and a count with how much of it exists. A name is never broken inside a word; what a line cannot hold is said shorter.
 */
import { startedWords, type RoomSummary } from './summary';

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

/** The wordings of the line under a room's name, long to short. A room with something wrong never drops it to fit. */
export const subWordings = (s: Pick<RoomSummary, 'sub' | 'short'>): string[] => [s.sub, ...(s.short ?? [s.sub.split(/ \u00B7 | \(/)[0]])];

/** The figure's words, longest first: a room of records says how many of its entries are started. */
export function figureUnits(s: RoomSummary): string[] {
  if (s.money) return [s.unit, 'USD'];
  const of = s.started?.of, n = s.started?.n;
  const more = of === undefined || (of === 1 && n) ? [] : [`${s.unit}, ${of === 1 || n === 0 ? 'none' : n === of ? 'all' : n} started`];
  return [...(of === 1 && !n ? [`${s.unit}, not started`] : more), s.unit, s.unit.split(' ').pop() ?? ''].filter(Boolean);
}
/** The started count on its own line, when the figure's line did not take it. */
export const startedLine = (s: RoomSummary, unit: string | undefined): string[] => (unit && /started$/.test(unit) ? [] : startedWords(s));
