import { Skull, Crosshair, Shield, Swords, Brain } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { RadarDataPoint } from '@/types/unique-tab-improvements';
import { ENEMY_ARCHETYPES } from '@/lib/combat/definitions';
import type { EnemyArchetype } from '@/types/combat-simulator';
import type { EntityMetadata } from '@/types/game-metadata';
import { sameStatAxis, statAxisOf, ueAttributeOf } from '@/lib/bestiary/elite-stat-axes';
import { renderModifierInfo } from '@/lib/gas-codegen';
import { EXPANDED_ARCHETYPES } from '@/lib/seed-data/sub_bestiary/data-expanded';
export type { BtTreeNode, ExpandedWaveConfig } from '@/lib/seed-data/sub_bestiary/data-expanded';
export { BT_TREE, EXPANDED_WAVES } from '@/lib/seed-data/sub_bestiary/data-expanded';
import {
  ACCENT_RED, ACCENT_CYAN, ACCENT_PURPLE, ACCENT_EMERALD,
  STATUS_WARNING, STATUS_INFO, ACCENT_ORANGE, ACCENT_PINK,
  STATUS_SUCCESS, STATUS_NEUTRAL,
  MODULE_COLORS, ACCENT_PURPLE_BOLD,
} from '@/lib/chart-colors';

/* ── Subtab definitions ──────────────────────────────────────────────────── */

export type BestiarySubtab = 'features' | 'archetypes' | 'ai-logic' | 'encounters';

export interface BestiarySubtabDef {
  key: BestiarySubtab;
  label: string;
  icon: LucideIcon;
  narrative: string;
  subtitle: string;
}

export const BESTIARY_SUBTABS: BestiarySubtabDef[] = [
  { key: 'archetypes', label: 'Archetypes & Stats', icon: Skull, narrative: 'Define Enemies', subtitle: 'Enemy roster, stat blocks, radar comparison & elite modifiers' },
  { key: 'ai-logic', label: 'AI Logic & Senses', icon: Brain, narrative: 'Give Them Brains', subtitle: 'Behavior trees, perception cones & aggro tables' },
  { key: 'encounters', label: 'Encounters', icon: Swords, narrative: 'Place in World', subtitle: 'Spawn waves, formations, difficulty curves & tactics' },
];

/* ── Archetype definitions ─────────────────────────────────────────────── */

/**
 * Archetype icons are referenced by KEY. `ArchetypeConfig` used to carry the lucide component
 * itself, and a catalog entity is persisted with `JSON.stringify` — which reduced the component
 * to `{}`, a hollow value that kept the key alive and so passed every presence check (measured
 * 2026-09-22: 13 keys in, 13 out, one hollow). A string survives persistence; the component is
 * looked up at render time.
 */
export type ArchetypeIconKey = 'skull' | 'crosshair' | 'shield' | 'swords' | 'brain';

export const ARCHETYPE_ICONS: Record<ArchetypeIconKey, LucideIcon> = {
  skull: Skull, crosshair: Crosshair, shield: Shield, swords: Swords, brain: Brain,
};

/**
 * The icon for an archetype — including one read back from storage or ingested, whose key
 * may be absent or unknown. Falls back to the generic enemy glyph rather than rendering nothing.
 */
export function archetypeIcon(a: { iconKey?: string }): LucideIcon {
  return (a.iconKey && ARCHETYPE_ICONS[a.iconKey as ArchetypeIconKey]) || Skull;
}

export type EnemyRole = 'melee' | 'ranged' | 'tank' | 'healer' | 'caster' | 'swarm';

/**
 * The one role -> colour vocabulary for every bestiary chart (role donut, spawn formation).
 * A role keeps the same hue on every surface; keyed by EnemyRole so a new role cannot
 * fall through to a shared neutral.
 */
export const ENEMY_ROLE_COLORS: Record<EnemyRole, string> = {
  melee: ACCENT_RED,
  ranged: ACCENT_PURPLE_BOLD,
  tank: MODULE_COLORS.content,
  healer: ACCENT_EMERALD,
  caster: ACCENT_CYAN,
  swarm: ACCENT_PINK,
};
export type EnemyCategory = 'Humanoid' | 'Beast' | 'Droid' | 'Force-sensitive' | 'Undead';
export type EnemyTier = 'minion' | 'standard' | 'elite' | 'boss' | 'raid-boss';

export interface ArchetypeConfig {
  id: string;
  label: string;
  /** A key into `ARCHETYPE_ICONS`, never the component: this payload is persisted as JSON. */
  iconKey: ArchetypeIconKey;
  color: string;
  class: string;
  role: EnemyRole;
  category: EnemyCategory;
  tier: EnemyTier;
  area: string;
  stats: { label: string; value: number }[];
  abilities: string[];
  btSummary: Record<string, string>;
  featureName: string;
}

export type GroupBy = 'none' | 'class' | 'role' | 'category' | 'tier' | 'area';

/* ── UI metadata per combat archetype ID ─────────────────────────────── */

interface ArchetypeUIMeta {
  iconKey: ArchetypeIconKey;
  color: string;
  class: string;
  role: EnemyRole;
  category: EnemyCategory;
  tier: EnemyTier;
  area: string;
  btSummary: Record<string, string>;
  featureName: string;
}

const UI_META: Record<string, ArchetypeUIMeta> = {
  'melee-grunt': {
    iconKey: 'skull', color: ACCENT_RED, class: 'Warrior', role: 'melee',
    category: 'Humanoid', tier: 'minion', area: 'Whisper Woods',
    btSummary: { Idle: 'Stand and look around', Patrol: 'Walk waypoint path', Chase: 'Sprint to player', Attack: 'Melee combo swing' },
    featureName: 'Enemy archetypes',
  },
  'ranged-caster': {
    iconKey: 'crosshair', color: ACCENT_PURPLE_BOLD, class: 'Mage', role: 'ranged',
    category: 'Humanoid', tier: 'standard', area: 'Crystal Caves',
    btSummary: { Idle: 'Scan for threats', Patrol: 'Float between positions', Chase: 'Maintain safe distance', Attack: 'Cast ranged projectile' },
    featureName: 'Enemy archetypes',
  },
  'brute': {
    iconKey: 'shield', color: MODULE_COLORS.content, class: 'Tank', role: 'tank',
    category: 'Humanoid', tier: 'elite', area: 'Bandit Camp',
    btSummary: { Idle: 'Guard assigned area', Patrol: 'Slow stomp circuit', Chase: 'Charge with knockback', Attack: 'Ground slam AoE' },
    featureName: 'Enemy archetypes',
  },
  'elite-knight': {
    iconKey: 'swords', color: MODULE_COLORS.core, class: 'Elite', role: 'melee',
    category: 'Humanoid', tier: 'elite', area: 'Ruined Keep',
    btSummary: { Idle: 'Guard post vigilantly', Patrol: 'Precise patrol route', Chase: 'Measured pursuit', Attack: 'Slash and shield bash' },
    featureName: 'Enemy archetypes',
  },
};

/* ── Derive normalized stats & radar from combat data ────────────────── */

const maxHp = Math.max(...ENEMY_ARCHETYPES.map(a => a.baseAttributes.maxHealth));
const maxAp = Math.max(...ENEMY_ARCHETYPES.map(a => a.baseAttributes.attackPower));
const maxDex = Math.max(...ENEMY_ARCHETYPES.map(a => a.baseAttributes.dexterity));
const maxRange = Math.max(...ENEMY_ARCHETYPES.map(a => a.aggroRange));
const maxArmor = Math.max(...ENEMY_ARCHETYPES.map(a => a.baseAttributes.armor));
const maxIntel = Math.max(...ENEMY_ARCHETYPES.map(a => a.baseAttributes.intelligence));
const minInterval = Math.min(...ENEMY_ARCHETYPES.map(a => a.attackIntervalSec));

function deriveStats(arch: EnemyArchetype): { label: string; value: number }[] {
  return [
    { label: 'HP', value: Math.round(arch.baseAttributes.maxHealth / maxHp * 100) },
    { label: 'Damage', value: Math.round(arch.baseAttributes.attackPower / maxAp * 100) },
    { label: 'Speed', value: Math.round(arch.baseAttributes.dexterity / maxDex * 100) },
    { label: 'Range', value: Math.round(arch.aggroRange / maxRange * 100) },
  ];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function deriveRadar(arch: EnemyArchetype): RadarDataPoint[] {
  return [
    { axis: 'HP', value: round2(arch.baseAttributes.maxHealth / maxHp) },
    { axis: 'Damage', value: round2(arch.baseAttributes.attackPower / maxAp) },
    { axis: 'Speed', value: round2(arch.baseAttributes.dexterity / maxDex) },
    { axis: 'Range', value: round2(arch.aggroRange / maxRange) },
    { axis: 'Aggression', value: round2(minInterval / arch.attackIntervalSec) },
    { axis: 'Resilience', value: round2(arch.baseAttributes.armor / maxArmor * 0.5 + arch.baseAttributes.maxHealth / maxHp * 0.5) },
    { axis: 'Intelligence', value: round2(arch.baseAttributes.intelligence / maxIntel) },
  ];
}

/* ── Build unified ARCHETYPES from combat source ─────────────────────── */

const DERIVED_ARCHETYPES: ArchetypeConfig[] = ENEMY_ARCHETYPES
  .filter(arch => UI_META[arch.id])
  .map(arch => {
    const meta = UI_META[arch.id];
    return {
      id: arch.id,
      label: arch.name,
      iconKey: meta.iconKey,
      color: meta.color,
      class: meta.class,
      role: meta.role,
      category: meta.category,
      tier: meta.tier,
      area: meta.area,
      stats: deriveStats(arch),
      abilities: arch.abilities.map(a => a.name),
      btSummary: meta.btSummary,
      featureName: meta.featureName,
    };
  });

/* ── KOTOR Enemy Archetypes ───────────────────────────────────────────── */

const KOTOR_ARCHETYPES: ArchetypeConfig[] = [
  {
    id: 'rakghoul', label: 'Rakghoul', iconKey: 'skull', color: STATUS_SUCCESS,
    class: 'AARPGEnemy_Rakghoul', role: 'swarm', category: 'Beast', tier: 'minion', area: 'Taris',
    stats: [{ label: 'HP', value: 20 }, { label: 'ATK', value: 25 }, { label: 'DEF', value: 15 }, { label: 'SPD', value: 65 }, { label: 'INT', value: 8 }],
    abilities: ['Claw Slash', 'Plague Bite'],
    btSummary: { Sense: 'Proximity 8m', Attack: 'Swarm target', Special: '25% plague on bite' },
    featureName: 'Rakghoul Enemy',
  },
  {
    id: 'kinrath', label: 'Kinrath', iconKey: 'skull', color: ACCENT_EMERALD,
    class: 'AARPGEnemy_Kinrath', role: 'melee', category: 'Beast', tier: 'standard', area: 'Kashyyyk',
    stats: [{ label: 'HP', value: 35 }, { label: 'ATK', value: 30 }, { label: 'DEF', value: 20 }, { label: 'SPD', value: 70 }, { label: 'INT', value: 10 }],
    abilities: ['Venomous Sting', 'Burrow Ambush'],
    btSummary: { Sense: 'Vibration 10m', Attack: 'Sting and retreat', Special: '30% poison on sting' },
    featureName: 'Kinrath Enemy',
  },
  {
    id: 'kath-hound', label: 'Kath Hound', iconKey: 'skull', color: STATUS_WARNING,
    class: 'AARPGEnemy_KathHound', role: 'swarm', category: 'Beast', tier: 'minion', area: 'Dantooine',
    stats: [{ label: 'HP', value: 18 }, { label: 'ATK', value: 20 }, { label: 'DEF', value: 12 }, { label: 'SPD', value: 75 }, { label: 'INT', value: 5 }],
    abilities: ['Bite', 'Pack Howl'],
    btSummary: { Sense: 'Scent 12m', Attack: 'Lunge bite', Special: 'Pack howl buffs nearby allies' },
    featureName: 'Kath Hound Enemy',
  },
  {
    id: 'mandalorian-warrior', label: 'Mandalorian Warrior', iconKey: 'shield', color: ACCENT_CYAN,
    class: 'AARPGEnemy_MandalorianWarrior', role: 'ranged', category: 'Humanoid', tier: 'elite', area: 'Dxun',
    stats: [{ label: 'HP', value: 60 }, { label: 'ATK', value: 55 }, { label: 'DEF', value: 55 }, { label: 'SPD', value: 45 }, { label: 'INT', value: 50 }],
    abilities: ['Blaster Volley', 'Wrist Rocket', 'Power Shield'],
    btSummary: { Sense: 'Visual 20m', Attack: 'Ranged burst then melee close', Special: 'Activates power shield below 50% HP' },
    featureName: 'Mandalorian Warrior Enemy',
  },
  {
    id: 'sith-assassin', label: 'Sith Assassin', iconKey: 'swords', color: ACCENT_PURPLE_BOLD,
    class: 'AARPGEnemy_SithAssassin', role: 'melee', category: 'Force-sensitive', tier: 'elite', area: 'Korriban',
    stats: [{ label: 'HP', value: 55 }, { label: 'ATK', value: 65 }, { label: 'DEF', value: 35 }, { label: 'SPD', value: 60 }, { label: 'INT', value: 55 }],
    abilities: ['Double-Bladed Strike', 'Force Cloak', 'Sneak Attack'],
    btSummary: { Sense: 'Force sense 15m', Attack: 'Stealth approach then burst', Special: 'Force Cloak grants invisibility for 4s' },
    featureName: 'Sith Assassin Enemy',
  },
  {
    id: 'terentatek', label: 'Terentatek', iconKey: 'skull', color: ACCENT_RED,
    class: 'AARPGEnemy_Terentatek', role: 'tank', category: 'Beast', tier: 'boss', area: 'Korriban',
    stats: [{ label: 'HP', value: 90 }, { label: 'ATK', value: 75 }, { label: 'DEF', value: 80 }, { label: 'SPD', value: 30 }, { label: 'INT', value: 15 }],
    abilities: ['Crushing Slam', 'Venomous Claw', 'Force Resistance'],
    btSummary: { Sense: 'Force attunement 25m', Attack: 'Charge and slam AoE', Special: 'Immune to Force powers' },
    featureName: 'Terentatek Boss',
  },
  {
    id: 'war-droid', label: 'War Droid', iconKey: 'shield', color: STATUS_INFO,
    class: 'AARPGEnemy_WarDroid', role: 'ranged', category: 'Droid', tier: 'standard', area: 'Nar Shaddaa',
    stats: [{ label: 'HP', value: 45 }, { label: 'ATK', value: 40 }, { label: 'DEF', value: 50 }, { label: 'SPD', value: 35 }, { label: 'INT', value: 20 }],
    abilities: ['Blaster Barrage', 'Shield Generator', 'Flamethrower'],
    btSummary: { Sense: 'Sensor array 18m', Attack: 'Sustained blaster fire', Special: 'Shield regenerates 10% every 8s' },
    featureName: 'War Droid Enemy',
  },
  {
    id: 'wookiee-berserker', label: 'Wookiee Berserker', iconKey: 'swords', color: ACCENT_ORANGE,
    class: 'AARPGEnemy_WookieeBerserker', role: 'melee', category: 'Humanoid', tier: 'elite', area: 'Kashyyyk',
    stats: [{ label: 'HP', value: 65 }, { label: 'ATK', value: 70 }, { label: 'DEF', value: 45 }, { label: 'SPD', value: 40 }, { label: 'INT', value: 20 }],
    abilities: ['Bowcaster Shot', 'Wookiee Rage', 'Crushing Grip'],
    btSummary: { Sense: 'Hearing 14m', Attack: 'Enraged melee chains', Special: 'Wookiee Rage: +40% damage when below 30% HP' },
    featureName: 'Wookiee Berserker Enemy',
  },
  {
    id: 'hssiss', label: 'Hssiss', iconKey: 'skull', color: ACCENT_PURPLE,
    class: 'AARPGEnemy_Hssiss', role: 'melee', category: 'Beast', tier: 'elite', area: 'Malachor V',
    stats: [{ label: 'HP', value: 55 }, { label: 'ATK', value: 50 }, { label: 'DEF', value: 40 }, { label: 'SPD', value: 55 }, { label: 'INT', value: 30 }],
    abilities: ['Dark Side Bite', 'Force Camouflage', 'Tail Sweep'],
    btSummary: { Sense: 'Dark Side aura 12m', Attack: 'Ambush from stealth', Special: 'Force Camouflage makes it invisible near dark side nexus' },
    featureName: 'Hssiss Enemy',
  },
  {
    id: 'darth-malak', label: 'Darth Malak', iconKey: 'swords', color: ACCENT_PINK,
    class: 'AARPGEnemy_DarthMalak', role: 'melee', category: 'Force-sensitive', tier: 'raid-boss', area: 'Star Forge',
    stats: [{ label: 'HP', value: 100 }, { label: 'ATK', value: 95 }, { label: 'DEF', value: 85 }, { label: 'SPD', value: 50 }, { label: 'INT', value: 95 }],
    abilities: ['Lightsaber Flurry', 'Force Lightning', 'Force Drain', 'Stasis Field'],
    btSummary: { Sense: 'Force omniscience 30m', Attack: 'Lightsaber combos + Force powers', Special: 'Drains life from captured Jedi to heal' },
    featureName: 'Darth Malak Boss',
  },
];

export const ARCHETYPES: ArchetypeConfig[] = [...DERIVED_ARCHETYPES, ...KOTOR_ARCHETYPES, ...EXPANDED_ARCHETYPES];

/* ── Elite Modifier System ────────────────────────────────────────────── */

export interface StatModifier {
  stat: string;
  /** Multiplicative: 1.5 = +50%, 0.8 = -20%. Additive values use flat field. */
  mult?: number;
  flat?: number;
  label: string;
}

export interface EliteModifier {
  id: string;
  name: string;
  color: string;
  icon: string;
  description: string;
  tier: 'minor' | 'major' | 'legendary';
  statMods: StatModifier[];
  /** UE5 GameplayEffect class name */
  geClass: string;
  /** Incompatible modifier IDs */
  excludes?: string[];
}

export const ELITE_MODIFIERS: EliteModifier[] = [
  {
    id: 'enraged', name: 'Enraged', color: ACCENT_RED, icon: '\u{1F525}',
    description: 'Berserk fury — deals more damage but takes more hits', tier: 'major',
    statMods: [
      { stat: 'Damage', mult: 1.5, label: '+50% Damage' },
      { stat: 'Speed', mult: 1.2, label: '+20% Speed' },
      { stat: 'HP', mult: 0.8, label: '-20% HP' },
    ],
    geClass: 'GE_Elite_Enraged', excludes: ['bolstered'],
  },
  {
    id: 'shielded', name: 'Shielded', color: ACCENT_CYAN, icon: '\u{1F6E1}\u{FE0F}',
    description: 'Absorbs all damage until shield HP is depleted', tier: 'major',
    statMods: [
      { stat: 'HP', flat: 30, label: '+30 Shield HP' },
      { stat: 'Speed', mult: 0.9, label: '-10% Speed' },
    ],
    geClass: 'GE_Elite_Shielded',
  },
  {
    id: 'vampiric', name: 'Vampiric', color: ACCENT_PURPLE, icon: '\u{1F9DB}',
    description: 'Heals on each successful hit against the player', tier: 'major',
    statMods: [
      { stat: 'HP', mult: 0.85, label: '-15% HP' },
      { stat: 'Damage', mult: 1.1, label: '+10% Damage' },
    ],
    geClass: 'GE_Elite_Vampiric',
  },
  {
    id: 'bolstered', name: 'Bolstered', color: ACCENT_EMERALD, icon: '\u{1F4AA}',
    description: 'Heavily armored — takes reduced damage from all sources', tier: 'minor',
    statMods: [
      { stat: 'HP', mult: 1.4, label: '+40% HP' },
      { stat: 'Speed', mult: 0.85, label: '-15% Speed' },
    ],
    geClass: 'GE_Elite_Bolstered', excludes: ['enraged'],
  },
  {
    id: 'arcane', name: 'Arcane', color: STATUS_INFO, icon: '\u{2728}',
    description: 'Empowered by arcane energy — increased crit and range', tier: 'minor',
    statMods: [
      { stat: 'Range', mult: 1.3, label: '+30% Range' },
      { stat: 'Damage', mult: 1.15, label: '+15% Damage' },
    ],
    geClass: 'GE_Elite_Arcane',
  },
  {
    id: 'molten', name: 'Molten', color: ACCENT_ORANGE, icon: '\u{1F30B}',
    description: 'Leaves fire trail on death — area denial on kill', tier: 'minor',
    statMods: [
      { stat: 'HP', mult: 1.15, label: '+15% HP' },
      { stat: 'Damage', mult: 1.1, label: '+10% Damage' },
    ],
    geClass: 'GE_Elite_Molten',
  },
  {
    id: 'swift', name: 'Swift', color: STATUS_WARNING, icon: '\u{26A1}',
    description: 'Extremely fast — closes distance quickly', tier: 'minor',
    statMods: [
      { stat: 'Speed', mult: 1.5, label: '+50% Speed' },
      { stat: 'HP', mult: 0.9, label: '-10% HP' },
    ],
    geClass: 'GE_Elite_Swift',
  },
  {
    id: 'commander', name: 'Commander', color: ACCENT_PINK, icon: '\u{1F451}',
    description: 'Aura buffs nearby allies — increases pack threat level', tier: 'legendary',
    statMods: [
      { stat: 'HP', mult: 1.6, label: '+60% HP' },
      { stat: 'Damage', mult: 1.25, label: '+25% Damage' },
      { stat: 'Speed', mult: 0.8, label: '-20% Speed' },
    ],
    geClass: 'GE_Elite_Commander',
  },
];

/**
 * Compute effective stat value after applying modifier stack. A statMod applies
 * to the stat on its AXIS (`Damage` drives `ATK`, `Speed` drives `SPD`), never
 * by label equality. The value is not capped at 100: NeonBar clamps its own
 * width, and a capped number would show a +25% mod as no change.
 */
export function applyModifiers(
  baseStat: number,
  statKey: string,
  modifiers: EliteModifier[],
): number {
  let value = baseStat;
  for (const mod of modifiers) {
    for (const sm of mod.statMods) {
      if (!sameStatAxis(statKey, sm.stat)) continue;
      if (sm.mult !== undefined) value = Math.round(value * sm.mult);
      if (sm.flat !== undefined) value = Math.round(value + sm.flat);
    }
  }
  return Math.max(0, value);
}

/** Tier badge colors for modifier tiers */
export const MODIFIER_TIER_COLORS: Record<EliteModifier['tier'], string> = {
  minor: STATUS_WARNING,
  major: ACCENT_RED,
  legendary: ACCENT_PINK,
};

/** A C++ float literal: `1.5f`, `30.0f` (`30f` is not valid C++). */
function cppFloat(n: number): string {
  return Number.isInteger(n) ? `${n}.0f` : `${n}f`;
}

/** Generate UE5 GameplayEffect C++ snippet for a modifier */
export function generateModifierGE(mod: EliteModifier): string {
  const lines: string[] = [
    `// ${mod.geClass}.h — Auto-generated Elite Modifier GameplayEffect`,
    `#pragma once`,
    `#include "CoreMinimal.h"`,
    `#include "GameplayEffect.h"`,
    `#include "${mod.geClass}.generated.h"`,
    ``,
    `/**`,
    ` * ${mod.name} — ${mod.description}`,
    ` * Tier: ${mod.tier}`,
    ` */`,
    `UCLASS()`,
    `class U${mod.geClass} : public UGameplayEffect`,
    `{`,
    `    GENERATED_BODY()`,
    `public:`,
    `    U${mod.geClass}();`,
    `};`,
    ``,
    `// ${mod.geClass}.cpp`,
    `#include "${mod.geClass}.h"`,
    `#include "AbilitySystemComponent.h"`,
    `#include "AbilitySystem/ARPGAttributeSet.h"`,
    ``,
    `U${mod.geClass}::U${mod.geClass}()`,
    `{`,
    `    DurationPolicy = EGameplayEffectDurationType::Infinite;`,
    `    StackingType = EGameplayEffectStackingType::AggregateByTarget;`,
    `    StackLimitCount = 1;`,
    ``,
  ];

  // Attributes resolve through the one stat-axis table, schema-down: an axis
  // with no FARPGAttributeInitRow field becomes the contract's TODO comment.
  for (const sm of mod.statMods) {
    const axis = statAxisOf(sm.stat);
    const attribute = axis ? ueAttributeOf(axis) : null;
    const unknownNote = `${sm.stat}: no UARPGAttributeSet field for this stat`;
    const ops: Array<['multiply' | 'add', number | undefined]> = [['multiply', sm.mult], ['add', sm.flat]];
    for (const [operation, magnitude] of ops) {
      if (magnitude === undefined) continue;
      lines.push(`    // ${sm.label}`);
      lines.push(...renderModifierInfo({ attribute, operation, magnitude: cppFloat(magnitude), unknownNote }));
    }
  }

  lines.push(`}`);
  return lines.join('\n');
}

/* ── AI pipeline nodes ─────────────────────────────────────────────────── */

export const AI_PIPELINE = [
  { label: 'AIController', featureName: 'AARPGAIController' },
  { label: 'Perception', featureName: 'AI Perception' },
  { label: 'Behavior Tree', featureName: 'Behavior Tree' },
  { label: 'EQS', featureName: 'EQS queries' },
  { label: 'Actions', featureName: 'Enemy Gameplay Abilities' },
];

/* ── 5.1 Archetype Comparison Radar data (derived from combat) ───────── */

export const RADAR_AXES = ['HP', 'Damage', 'Speed', 'Range', 'Aggression', 'Resilience', 'Intelligence'];

/** Radar data for each combat archetype, keyed by archetype id */
const COMBAT_RADAR_DATA: Record<string, RadarDataPoint[]> = Object.fromEntries(
  ENEMY_ARCHETYPES.filter(a => UI_META[a.id]).map(arch => [arch.id, deriveRadar(arch)]),
);

/** Role-based range/aggression defaults (normalized 0-1) for stat-derived radar */
const ROLE_RANGE: Record<EnemyRole, number> = { melee: 0.25, ranged: 0.70, tank: 0.20, healer: 0.55, caster: 0.80, swarm: 0.15 };
const ROLE_AGGRESSION: Record<EnemyRole, number> = { melee: 0.70, ranged: 0.50, tank: 0.40, healer: 0.25, caster: 0.60, swarm: 0.85 };

/** Derive 7-axis radar from stat array (HP/ATK/DEF/SPD/INT 0-100) */
function deriveRadarFromStats(arch: ArchetypeConfig): RadarDataPoint[] {
  const val = (label: string) => (arch.stats.find(s => s.label === label)?.value ?? 0) / 100;
  const hp = val('HP');
  const def = val('DEF');
  return [
    { axis: 'HP', value: round2(hp) },
    { axis: 'Damage', value: round2(val('ATK')) },
    { axis: 'Speed', value: round2(val('SPD')) },
    { axis: 'Range', value: round2(ROLE_RANGE[arch.role]) },
    { axis: 'Aggression', value: round2(ROLE_AGGRESSION[arch.role]) },
    { axis: 'Resilience', value: round2(hp * 0.5 + def * 0.5) },
    { axis: 'Intelligence', value: round2(val('INT')) },
  ];
}

/** Unified radar data covering all archetypes */
export const RADAR_DATA: Record<string, RadarDataPoint[]> = (() => {
  const combined: Record<string, RadarDataPoint[]> = { ...COMBAT_RADAR_DATA };
  for (const arch of ARCHETYPES) {
    if (!combined[arch.id]) combined[arch.id] = deriveRadarFromStats(arch);
  }
  return combined;
})();

/** Player baseline radar */
export const RADAR_PLAYER: RadarDataPoint[] = [
  { axis: 'HP', value: 0.70 }, { axis: 'Damage', value: 0.75 }, { axis: 'Speed', value: 0.80 },
  { axis: 'Range', value: 0.60 }, { axis: 'Aggression', value: 0.60 }, { axis: 'Resilience', value: 0.65 },
  { axis: 'Intelligence', value: 0.70 },
];

/* ── 5.2 Behavior Tree Flowchart data ────────────────────────────────── */
/* Canonical hierarchical tree (BtTreeNode / BT_TREE) lives in data-expanded.ts
   and is re-exported above. */

/* ── 5.3 Perception Cone data ────────────────────────────────────────── */

export interface DetectedEntity {
  label: string;
  x: number;
  y: number;
  color: string;
  inCone: boolean;
  inHearing: boolean;
}

export const DETECTED_ENTITIES: DetectedEntity[] = [
  { label: 'Player', x: 44.7, y: 24.4, color: ACCENT_RED, inCone: true, inHearing: true },
  { label: 'NPC', x: 93.4, y: 81.3, color: STATUS_SUCCESS, inCone: false, inHearing: true },
  { label: 'Distant', x: 20.3, y: 109.7, color: STATUS_NEUTRAL, inCone: false, inHearing: false },
];

/* ── 5.4 Difficulty Curve data ───────────────────────────────────────── */

export interface DifficultyPoint { level: number; value: number; }

export const DIFFICULTY_GRUNT: DifficultyPoint[] = [
  { level: 1, value: 85 }, { level: 5, value: 75 }, { level: 10, value: 60 },
  { level: 15, value: 50 }, { level: 20, value: 40 }, { level: 25, value: 30 },
  { level: 30, value: 22 }, { level: 35, value: 15 }, { level: 40, value: 10 },
  { level: 45, value: 8 }, { level: 50, value: 5 },
];

export const DIFFICULTY_CASTER: DifficultyPoint[] = [
  { level: 1, value: 95 }, { level: 5, value: 88 }, { level: 10, value: 78 },
  { level: 15, value: 68 }, { level: 20, value: 58 }, { level: 25, value: 48 },
  { level: 30, value: 40 }, { level: 35, value: 32 }, { level: 40, value: 25 },
  { level: 45, value: 20 }, { level: 50, value: 15 },
];

export const DIFFICULTY_BRUTE: DifficultyPoint[] = [
  { level: 1, value: 100 }, { level: 5, value: 95 }, { level: 10, value: 90 },
  { level: 15, value: 82 }, { level: 20, value: 72 }, { level: 25, value: 62 },
  { level: 30, value: 55 }, { level: 35, value: 48 }, { level: 40, value: 40 },
  { level: 45, value: 32 }, { level: 50, value: 28 },
];

/** Difficulty-curve series; label + colour resolved from ARCHETYPES by id. */
export const DIFFICULTY_SERIES: { id: string; label: string; color: string; data: DifficultyPoint[] }[] = [
  { id: 'melee-grunt', data: DIFFICULTY_GRUNT },
  { id: 'ranged-caster', data: DIFFICULTY_CASTER },
  { id: 'brute', data: DIFFICULTY_BRUTE },
].map(s => ({ ...s, ...archetypeIdentity(s.id) }));

/* ── 5.5 Spawn Wave Choreographer data ───────────────────────────────── */

export interface SpawnPoint { id: number; x: number; y: number; order: number; role?: EnemyRole; color?: string; }

export const SPAWN_POINTS: SpawnPoint[] = [
  { id: 1, x: 70, y: 15.6, order: 1, role: 'melee', color: ENEMY_ROLE_COLORS.melee },
  { id: 2, x: 116.7, y: 38.9, order: 2, role: 'ranged', color: ENEMY_ROLE_COLORS.ranged },
  { id: 3, x: 116.7, y: 93.3, order: 3, role: 'tank', color: ENEMY_ROLE_COLORS.tank },
  { id: 4, x: 70, y: 120.6, order: 4, role: 'melee', color: ENEMY_ROLE_COLORS.melee },
  { id: 5, x: 23.3, y: 93.3, order: 5, role: 'caster', color: ENEMY_ROLE_COLORS.caster },
  { id: 6, x: 23.3, y: 38.9, order: 6, role: 'healer', color: ENEMY_ROLE_COLORS.healer },
];

export interface WaveConfig { id: number; delay: string; count: number; archetype: string; }

export const WAVE_TIMELINE: WaveConfig[] = [
  { id: 1, delay: '0s', count: 3, archetype: 'Grunt' },
  { id: 2, delay: '60s', count: 4, archetype: 'Mixed' },
  { id: 3, delay: '120s', count: 5, archetype: 'Brute+Caster' },
];

/* ── 5.6 Archetype Builder ───────────────────────────────────────────── */

export const ABILITY_POOL = ['Slash Attack', 'Shield Bash', 'Charge', 'Fireball', 'Frost Nova', 'Teleport', 'Heavy Slam', 'Stomp AoE', 'Taunt', 'Poison Dart', 'Heal Aura', 'Berserk'];
export const BT_PRESETS = ['Aggressive', 'Defensive', 'Passive'] as const;

/* ── 5.7 Kill/Death Statistics data ──────────────────────────────────── */

export interface ArchetypeStats {
  id: string;
  label: string;
  color: string;
  timesSpawned: number;
  timesKilled: number;
  avgLifespan: string;
  totalDmgDealt: number;
  killsOnPlayer: number;
  dangerRank: number;
}

type KillDeathRow = Omit<ArchetypeStats, 'label' | 'color'>;

/** Label + colour for an archetype id: ARCHETYPES is the single owner of identity. */
export function archetypeIdentity(id: string): { label: string; color: string } {
  const a = ARCHETYPES.find(x => x.id === id);
  if (!a) throw new Error(`Unknown archetype id: ${id}`);
  return { label: a.label, color: a.color };
}

const KILL_DEATH_ROWS: KillDeathRow[] = [
  { id: 'melee-grunt', timesSpawned: 1247, timesKilled: 1198, avgLifespan: '18.3s', totalDmgDealt: 45230, killsOnPlayer: 23, dangerRank: 3 },
  { id: 'ranged-caster', timesSpawned: 843, timesKilled: 801, avgLifespan: '24.7s', totalDmgDealt: 67890, killsOnPlayer: 31, dangerRank: 4 },
  { id: 'brute', timesSpawned: 412, timesKilled: 356, avgLifespan: '42.1s', totalDmgDealt: 89450, killsOnPlayer: 67, dangerRank: 1 },
  { id: 'elite-knight', timesSpawned: 298, timesKilled: 241, avgLifespan: '38.5s', totalDmgDealt: 72340, killsOnPlayer: 52, dangerRank: 2 },
];

export const KILL_DEATH_STATS: ArchetypeStats[] = KILL_DEATH_ROWS.map(r => ({ ...r, ...archetypeIdentity(r.id) }));

export const MAX_KILLS_ON_PLAYER = Math.max(...KILL_DEATH_STATS.map(a => a.killsOnPlayer)) || 1;

export const DEATH_CAUSES = [
  { cause: 'Sword', pct: 45, color: ACCENT_RED },
  { cause: 'Fireball', pct: 30, color: MODULE_COLORS.content },
  { cause: 'Fall', pct: 15, color: MODULE_COLORS.core },
  { cause: 'Other', pct: 10, color: STATUS_NEUTRAL },
];

/* ── 5.8 AI Decision Debugger data ───────────────────────────────────── */

export interface DecisionEntry {
  tick: number;
  type: 'evaluation' | 'selection' | 'unexpected';
  summary: string;
  details: string;
}

export const DECISION_LOG: DecisionEntry[] = [
  { tick: 847, type: 'evaluation', summary: 'Evaluated Chase->Attack path', details: 'InRange=true (450cm < 500cm). Blackboard: TargetActor=BP_PlayerCharacter_C1, LastKnownPos=(1240, 830, 0). Selected: Attack_Melee with priority 0.92.' },
  { tick: 848, type: 'selection', summary: 'Selected Attack_Melee ability', details: 'Cooldown check: READY (elapsed 1.8s > 1.2s CD). Damage roll: 65 * 1.1 modifier = 71.5. Animation montage: AM_Slash_01 queued.' },
  { tick: 851, type: 'unexpected', summary: 'Target lost during attack windup', details: 'Target moved behind cover at tick 850. LOS check failed. Aborting Attack_Melee, falling back to Chase state. NavMesh recalculation triggered.' },
  { tick: 855, type: 'evaluation', summary: 'EQS query: FindFlankPosition', details: 'Scored 8 candidate positions. Best: (1340, 790, 0) score=0.87. Factors: distance_to_target=0.9, cover_value=0.85, teammate_spacing=0.8.' },
  { tick: 860, type: 'selection', summary: 'Patrol fallback after chase timeout', details: 'Chase duration exceeded MaxChaseTime (15s). Target distance: 2100cm > MaxChaseRange (1500cm). Returning to last patrol waypoint index=3.' },
];

/* ── 5.9 Aggro Table data ────────────────────────────────────────────── */

export interface AggroEntry {
  target: string;
  threat: number;
  color: string;
  breakdown: { source: string; pct: number }[];
}

export const AGGRO_TABLE: AggroEntry[] = [
  { target: 'Player', threat: 85, color: ACCENT_RED, breakdown: [{ source: 'Damage', pct: 60 }, { source: 'Proximity', pct: 25 }, { source: 'Taunt', pct: 15 }] },
  { target: 'Companion', threat: 45, color: MODULE_COLORS.content, breakdown: [{ source: 'Damage', pct: 55 }, { source: 'Proximity', pct: 35 }, { source: 'Taunt', pct: 10 }] },
  { target: 'Decoy', threat: 20, color: STATUS_WARNING, breakdown: [{ source: 'Damage', pct: 10 }, { source: 'Proximity', pct: 30 }, { source: 'Taunt', pct: 60 }] },
];

export interface AggroEvent { time: string; from: string; to: string; reason: string; }

export const AGGRO_EVENTS: AggroEvent[] = [
  { time: '00:42', from: 'Companion', to: 'Player', reason: 'Player dealt 340 burst damage' },
  { time: '01:15', from: 'Player', to: 'Decoy', reason: 'Decoy ability: Taunt (forced 3s)' },
  { time: '01:28', from: 'Decoy', to: 'Player', reason: 'Taunt expired, Player proximity closest' },
];

/* ── 5.10 Enemy Group Tactics data ───────────────────────────────────── */

export interface TacticsEnemy {
  id: number;
  x: number;
  y: number;
  role: 'attacking' | 'flanking' | 'waiting';
  label: string;
}

export const TACTICS_ENEMIES: TacticsEnemy[] = [
  { id: 1, x: 48, y: 32, role: 'attacking', label: 'ATK-1' },
  { id: 2, x: 112, y: 44, role: 'attacking', label: 'ATK-2' },
  { id: 3, x: 128, y: 96, role: 'flanking', label: 'FLK-1' },
  { id: 4, x: 24, y: 104, role: 'waiting', label: 'WAIT-1' },
  { id: 5, x: 136, y: 24, role: 'waiting', label: 'WAIT-2' },
];

/** Group-tactics rules the planner map and its config chips both read. */
export const TACTICS_CONFIG = { maxSimultaneous: 2, flankingEnabled: true } as const;

export const TACTICS_ROLE_COLORS: Record<TacticsEnemy['role'], string> = {
  attacking: ACCENT_RED,
  flanking: MODULE_COLORS.content,
  waiting: STATUS_NEUTRAL,
};

/* ── Entity Metadata ─────────────────────────────────────────────────────── */

const TIER_DISPLAY: Record<string, string> = {
  'minion': 'Minion', 'standard': 'Standard', 'elite': 'Elite', 'boss': 'Boss', 'raid-boss': 'Raid-Boss',
};

export const ENEMY_METADATA: EntityMetadata[] = ARCHETYPES.map(arch => ({
  id: arch.id,
  name: arch.label,
  category: arch.category,
  subcategory: arch.class,
  tags: [
    arch.role,
    arch.category.toLowerCase(),
    ...arch.abilities.map(a => a.toLowerCase().replace(/\s+/g, '-')),
  ],
  tier: TIER_DISPLAY[arch.tier] ?? arch.tier,
  area: arch.area,
}));

/* ── Tier glow colors for archetype cards ────────────────────────────── */

export const TIER_GLOW_COLORS: Record<EnemyTier, string> = {
  'minion': STATUS_NEUTRAL,
  'standard': STATUS_INFO,
  'elite': ACCENT_PURPLE_BOLD,
  'boss': ACCENT_ORANGE,
  'raid-boss': STATUS_WARNING,
};

/* ── Precomputed stat averages across all archetypes ─────────────────── */

export const STAT_AVERAGES: Record<string, number> = (() => {
  const sums: Record<string, { total: number; count: number }> = {};
  for (const arch of ARCHETYPES) {
    for (const stat of arch.stats) {
      if (!sums[stat.label]) sums[stat.label] = { total: 0, count: 0 };
      sums[stat.label].total += stat.value;
      sums[stat.label].count += 1;
    }
  }
  return Object.fromEntries(
    Object.entries(sums).map(([label, { total, count }]) => [label, Math.round(total / count)])
  );
})();

/** All unique areas across all archetypes. */
export const ALL_AREAS = [...new Set(ARCHETYPES.map(a => a.area))].sort();
/** All unique categories across all archetypes. */
export const ALL_CATEGORIES: ArchetypeConfig['category'][] = ['Humanoid', 'Beast', 'Droid', 'Force-sensitive', 'Undead'];
/** All unique tiers across all archetypes. */
export const ALL_TIERS: ArchetypeConfig['tier'][] = ['minion', 'standard', 'elite', 'boss', 'raid-boss'];
/** All unique roles across all archetypes. */
export const ALL_ROLES: ArchetypeConfig['role'][] = ['melee', 'ranged', 'tank', 'healer', 'caster', 'swarm'];
