/**
 * Which drawn miniature symbolises an area, and where its file lives. A symbol is never the game's own art.
 *
 * `FloorL0Area.symbol` (an art-set key) wins. Until the derived structure names one for every area, a known area id
 * maps to the universal set's key (the prototype's `model.js` `ART` vocabulary: production areas, not game content),
 * and anything else takes its group's symbol (the contract's rule for an absent `symbol`).
 *
 * Files: the universal set is served from `public/floor/art/<key>[-plan|-ghost].webp`; a game theme's art set
 * (`pof.theme/1` `art`) lives in the game repo and is read through `FloorSource.mediaUrl`. A key the theme's set lacks,
 * and any themed file that fails to load, falls back to the universal one (`ArtImg`).
 */
import type { PofTheme } from '@pof-std/contracts';
import type { FloorL0Area } from '@/lib/floor/types';
import type { AreaState } from '@/lib/floor/states';

const ART: Readonly<Record<string, string>> = {
  affixes: 'affixes', 'crafting-recipes': 'crafting', items: 'items', 'loot-tables': 'loot', currencies: 'currency',
  vendors: 'vendor', quests: 'quests', codex: 'codex', achievements: 'achievements', economy: 'economy',
  'zone-map': 'zones', 'dialog-trees': 'dialogue', factions: 'factions', 'story-arcs': 'story', bestiary: 'bestiary',
  characters: 'characters', music: 'music', ambient: 'ambience', cutscenes: 'cutscenes', vfx: 'vfx',
  'hud-elements': 'hud', 'icon-sets': 'icons', materials: 'materials', spellbook: 'spellbook',
  'status-effects': 'status', 'input-schemes': 'controls', 'player-movement': 'movement', 'combat-map': 'combat',
  'state-graph': 'state-graph', 'ai-difficulty': 'ai', 'llm-cost': 'llm-cost', 'save-points': 'saving',
  tech: 'tech', vision: 'vision', 'screen-flow': 'screen-flow', 'tutorial-beats': 'onboarding',
  weapons: 'weapons', vehicles: 'vehicles', acts: 'story', districts: 'districts', 'boss-arenas': 'boss-arenas',
  dialogue: 'dialogue', enemies: 'enemies', sfx: 'sfx', ambience: 'ambience', 'voice-lines': 'voice',
  hud: 'hud', props: 'props', store: 'store', abilities: 'abilities', controls: 'controls', saving: 'saving',
  equipment: 'equipment', arena: 'arena', 'poses-cassian': 'poses', 'poses-severus': 'poses',
  'poses-retiarius': 'poses', 'poses-secutor': 'poses', effects: 'vfx', voice: 'voice', battle: 'battle',
};
/** Each group's own symbol (an area of the group with no symbol of its own takes it). */
const GROUP_ART: Readonly<Record<string, string>> = { equipment: 'items', story: 'quests', assets: 'characters', gameplay: 'controls', core: 'tech' };

export function symbolFor(a: Pick<FloorL0Area, 'id' | 'group' | 'symbol'>): string {
  return a.symbol ?? ART[a.id] ?? GROUP_ART[a.group] ?? 'tech';
}

export type ArtVariant = '' | 'plan' | 'ghost';

/** A measured room shows the full drawing; decided or proposed the plan drawing; no source or not in genre the ghost. */
export function variantFor(state: AreaState): ArtVariant {
  if (state === 'measured' || state === 'partial') return '';
  if (state === 'decision-only' || state === 'proposed') return 'plan';
  return 'ghost';
}

const file = (key: string, v: ArtVariant) => `${key}${v ? `-${v}` : ''}.webp`;

export const universalArt = (key: string, v: ArtVariant = ''): string => `/floor/art/${file(key, v)}`;

/** Resolves a symbol key to a URL: the game theme's set when it draws the key, else the universal set (`foreign` beside a themed one). */
export type ArtResolver = (key: string, v?: ArtVariant) => { src: string; fallback?: string; foreign?: true };

export function artResolver(theme: PofTheme | null, mediaUrl: (path: string) => string): ArtResolver {
  const set = theme?.art;
  return (key, v = '') => {
    const uni = universalArt(key, v);
    if (!set) return { src: uni };
    if (!set.keys.includes(key)) return { src: uni, foreign: true };
    return { src: mediaUrl(`${set.dir.replace(/\/+$/, '')}/${file(key, v)}`), fallback: uni };
  };
}
