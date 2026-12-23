/** What the rooms of the known catalogs show: the owner's columns with the steps each one rolls up, the kind of list and its grouping. */
import type { FloorL1 } from '@/lib/floor/types';

type OwnerFacet = readonly [string, string, RegExp];

export const OWNER: Readonly<Record<string, readonly OwnerFacet[]>> = {
  asset: [
    ['concept', 'Brief', /^(Concept Brief|Concept & Role|Family Brief)$/],
    ['art', 'Art / icon', /Icon 2D Art|Concept 2D Art|Heraldry Icon|Illustration|^Sprite$|Highlight 2D|Wireframe/],
    ['mesh', 'Mesh or sprite', /3D|^Mesh|Sprite Render|Mesh \/ Sprite|^Sprite$/],
    ['inEngine', 'In engine', /UE Packaging|Test Gate|Playable Gate/],
  ],
  creature: [
    ['lore', 'Lore known', /Lore/],
    ['art', 'Art', /Concept 2D Art|Icon 2D Art|Sprite Render|Material \/ Outfit/],
    ['animations', 'Animations', /Anim|Animation|Rig & Clips/],
    ['audio', 'Audio', /^VO$|Audio|SFX|Sound/],
    ['moveset', 'Moveset', /^Abilities$|Combat Anim/],
    ['ai', 'AI designed', /AI Behavior|Behavior \(NPC\)/],
    ['inEngine', 'In engine', /UE Packaging|Test Gate/],
  ],
  ability: [
    ['concept', 'Brief', /^Concept Brief$/],
    ['design', 'Designed (logic, targeting, balance)', /Effect Logic|Targeting|^Balance$|Combo|Synergy|Applies Status/],
    ['animations', 'Animation', /^Animation$/],
    ['vfx', 'VFX', /^VFX$/],
    ['art', 'Icon', /Icon 2D Art/],
    ['inEngine', 'In engine', /UE Packaging|Test Gate/],
  ],
  achievement: [
    ['icon', 'Icon designed', /Icon 2D Art/],
    ['conditions', 'Conditions', /Trigger & Progress/],
    ['difficulty', 'Difficulty', /(?!)/],
    ['implemented', 'Implemented', /UE Packaging|Test Gate/],
  ],
  quest: [
    ['concept', 'Brief', /^Concept Brief$/],
    ['objectives', 'Objectives', /Objective Graph|Triggers/],
    ['dialogue', 'NPC and dialogue', /NPC & Dialog/],
    ['rewards', 'Rewards', /^Rewards$/],
    ['inEngine', 'In engine', /UE Packaging|Test Gate/],
  ],
  generic: [
    ['concept', 'Brief', /^(Concept Brief|Concept & Role|Family Brief|Mesh \+ Skeleton)$/],
    ['art', 'Art / icon', /Icon 2D Art|Heraldry Icon|Illustration|Wireframe|Input Glyphs/],
    ['inEngine', 'In engine', /UE Packaging|Test Gate|Playable Gate/],
  ],
};
export const KIND_OF: Readonly<Record<string, string>> = {
  items: 'asset', props: 'asset', vfx: 'asset', materials: 'asset', 'icon-sets': 'asset', 'hud-elements': 'asset', currencies: 'asset',
  bestiary: 'creature', characters: 'creature', spellbook: 'ability', 'status-effects': 'ability', achievements: 'achievement', quests: 'quest',
};
/** Kinds whose owner facets are kept even when no step measures them (shown as unknown, the owner asked for them). */
export const KEEP_UNMEASURED = new Set(['asset', 'creature', 'achievement', 'ability']);
export const KINDHINT: Readonly<Record<string, FloorL1['kindHint']>> = {
  items: 'library', bestiary: 'library', characters: 'library', spellbook: 'library', props: 'library', vfx: 'library', music: 'library', ambient: 'library',
  'status-effects': 'library', affixes: 'library', 'state-graph': 'library', 'combat-map': 'library', materials: 'library', 'icon-sets': 'library', 'hud-elements': 'library',
  achievements: 'table', quests: 'story', 'story-arcs': 'story', 'dialog-trees': 'story', cutscenes: 'story', 'tutorial-beats': 'story', codex: 'library',
  'save-points': 'info', 'input-schemes': 'info', 'player-movement': 'info', 'screen-flow': 'table', 'zone-map': 'table', 'loot-tables': 'table',
  'crafting-recipes': 'table', currencies: 'table', vendors: 'table', factions: 'table',
};
export const GROUP_KEY: Readonly<Record<string, string>> = { items: 'type', bestiary: 'tier', spellbook: 'kind', affixes: 'side', 'loot-tables': 'tier', 'zone-map': 'type', 'combat-map': 'kind', 'state-graph': 'kind' };
