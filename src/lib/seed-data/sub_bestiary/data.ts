import { Skull, Crosshair, Shield, Swords, Brain } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { ENEMY_ARCHETYPES } from '@/lib/combat/definitions';
import type { EnemyArchetype } from '@/types/combat-simulator';
import { sameStatAxis } from '@/lib/bestiary/elite-stat-axes';
import { EXPANDED_ARCHETYPES } from '@/lib/seed-data/sub_bestiary/data-expanded';
export type { BtTreeNode, ExpandedWaveConfig } from '@/lib/seed-data/sub_bestiary/data-expanded';
export { BT_TREE, EXPANDED_WAVES } from '@/lib/seed-data/sub_bestiary/data-expanded';
import { ACCENT_RED, ACCENT_CYAN, ACCENT_PURPLE, ACCENT_EMERALD, STATUS_WARNING, STATUS_INFO, ACCENT_ORANGE, ACCENT_PINK, STATUS_SUCCESS, MODULE_COLORS, ACCENT_PURPLE_BOLD } from '@/lib/chart-colors';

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

function deriveStats(arch: EnemyArchetype): { label: string; value: number }[] {
  return [
    { label: 'HP', value: Math.round(arch.baseAttributes.maxHealth / maxHp * 100) },
    { label: 'Damage', value: Math.round(arch.baseAttributes.attackPower / maxAp * 100) },
    { label: 'Speed', value: Math.round(arch.baseAttributes.dexterity / maxDex * 100) },
    { label: 'Range', value: Math.round(arch.aggroRange / maxRange * 100) },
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
