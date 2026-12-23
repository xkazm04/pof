import { ACCENT_CYAN, ACCENT_EMERALD_DARK, ACCENT_GREEN, ACCENT_ORANGE, ACCENT_PURPLE_BOLD, ACCENT_RED, MODULE_COLORS, STATUS_WARNING } from '@/lib/chart-colors';
import type { ParsedTag, ParsedAbility } from '@/lib/ue5-source-parser';
import { computeTagAudit, type TagAuditBreakdown } from '@/lib/ability/tag-audit';

/* ── 3.9 Tag Audit Dashboard data ──────────────────────────────────────── */

export interface AuditCategory { name: string; status: 'pass' | 'warning' | 'error'; count: number; detail: string }

export const TAG_AUDIT_CATEGORIES: AuditCategory[] = [
  { name: 'Duplicates', status: 'pass', count: 0, detail: 'No duplicate tags found' },
  { name: 'Unused', status: 'warning', count: 3, detail: 'Input.Interact, Damage.Fire, State.Invulnerable' },
  { name: 'Missing', status: 'error', count: 1, detail: 'Ability.RangedAttack referenced but not defined' },
  { name: 'Naming', status: 'pass', count: 0, detail: 'All tags follow naming convention' },
];

/* ── Combo Chain Builder data ────────────────────────────────────────── */

export interface ComboAbility {
  id: string;
  name: string;
  damage: number;
  manaCost: number;
  cooldown: number;
  /** Total animation duration in seconds */
  animDuration: number;
  /** Damage window within animation [startSec, endSec] */
  damageWindow: [number, number];
  /** Recovery frames after damage window (seconds) */
  recovery: number;
  color: string;
  /** UE5 gameplay tag */
  tag: string;
  /** Combo multiplier per hit in a chain (applies cumulatively) */
  comboMultiplier: number;
  damageType: 'Physical' | 'Fire' | 'Ice' | 'Lightning' | 'None';
}

/**
 * Build the derived Tag Audit from the real delta between gameplay tags
 * DECLARED in the parsed C++ source and the tags REFERENCED by the parsed
 * ability rules (ability / cooldown / activation-owned / activation-blocked).
 * Pure scoring lives in `@/lib/ability/tag-audit`.
 */
export function buildLiveTagAudit(
  abilities: ParsedAbility[],
  tags: ParsedTag[],
  appAuthoredTags: readonly string[] = [],
): TagAuditBreakdown {
  const declared = tags.map((t) => t.tagString);
  const referenced: string[] = [];
  for (const ab of abilities) {
    if (ab.abilityTag) referenced.push(ab.abilityTag);
    if (ab.cooldownTag) referenced.push(ab.cooldownTag);
    referenced.push(...ab.activationOwnedTags, ...ab.activationBlockedTags);
  }
  return computeTagAudit(declared, referenced, appAuthoredTags);
}

/** `A, B, C +2 more` — bounded tag listing for an audit category detail line. */
function listTags(tags: readonly string[], max = 3): string {
  const head = tags.slice(0, max).join(', ');
  return tags.length > max ? `${head} +${tags.length - max} more` : head;
}

/** Dotted, alphanumeric segments — the UE5 gameplay-tag naming convention. */
const TAG_NAME_RE = /^[A-Za-z0-9]+(\.[A-Za-z0-9]+)*$/;

/**
 * Derive the Tag Audit dashboard categories from a REAL {@link TagAuditBreakdown}.
 * Replaces the hand-written `TAG_AUDIT_CATEGORIES` fiction whenever live source
 * is parsed — every count here is a named set from the audit, not a guess.
 */
export function buildLiveTagAuditCategories(audit: TagAuditBreakdown): AuditCategory[] {
  const misnamed = [...audit.matched, ...audit.undeclared, ...audit.orphaned]
    .filter((t) => !TAG_NAME_RE.test(t))
    .sort();

  return [
    {
      name: 'Missing',
      status: audit.undeclared.length ? 'error' : 'pass',
      count: audit.undeclared.length,
      detail: audit.undeclared.length
        ? `${listTags(audit.undeclared)} referenced but never declared in C++`
        : 'Every referenced tag is declared in C++',
    },
    {
      name: 'Unused',
      status: audit.orphaned.length ? 'warning' : 'pass',
      count: audit.orphaned.length,
      detail: audit.orphaned.length
        ? `${listTags(audit.orphaned)} declared but referenced by no rule`
        : 'Every declared tag is referenced by a rule',
    },
    {
      name: 'Naming',
      status: misnamed.length ? 'warning' : 'pass',
      count: misnamed.length,
      detail: misnamed.length
        ? `${listTags(misnamed)} break the Dotted.Segment convention`
        : 'All tags follow the Dotted.Segment convention',
    },
    {
      name: 'App-authored',
      status: 'pass',
      count: audit.appReferenced.length,
      detail: audit.appReferenced.length
        ? `${listTags(audit.appReferenced)} referenced by saved ability specs`
        : 'No app-authored ability spec references a tag yet',
    },
  ];
}

/* ═══════════════════════════════════════════════════════════════════════════
 * Expanded Ability Catalog — Spellbook Scaling (100+ abilities)
 * ═══════════════════════════════════════════════════════════════════════════ */

export type AbilityCategory = 'Offensive' | 'Defensive' | 'Utility' | 'Passive' | 'Ultimate';
export type AbilityElement = 'Fire' | 'Ice' | 'Lightning' | 'Shadow' | 'Holy' | 'Physical' | 'Arcane' | 'Nature';
export type AbilityTier = 'basic' | 'advanced' | 'ultimate';

export interface SpellbookAbility {
  [key: string]: unknown;
  id: string;
  name: string;
  category: AbilityCategory;
  element: AbilityElement;
  tier: AbilityTier;
  damage: number;
  manaCost: number;
  cooldown: number;
  /** Normalized 0–1 radar stats: [Damage, Range, AoE, Speed, Efficiency] */
  radar: [number, number, number, number, number];
  description: string;
  color: string;
  tag: string;
}

export const ELEMENT_COLORS: Record<AbilityElement, string> = {
  Fire: ACCENT_RED, Ice: ACCENT_CYAN, Lightning: STATUS_WARNING,
  Shadow: ACCENT_PURPLE_BOLD, Holy: ACCENT_EMERALD_DARK, Physical: ACCENT_ORANGE,
  Arcane: MODULE_COLORS.core, Nature: ACCENT_GREEN,
};

function sa(id: string, n: string, c: AbilityCategory, e: AbilityElement, t: AbilityTier,
  d: number, m: number, cd: number, r: [number, number, number, number, number], desc: string, tag: string): SpellbookAbility {
  return { id, name: n, category: c, element: e, tier: t, damage: d, manaCost: m, cooldown: cd, radar: r, description: desc, color: ELEMENT_COLORS[e], tag };
}

export const SPELLBOOK_ABILITIES: SpellbookAbility[] = [
  // ── Offensive: Fire (5) ──
  sa('off-fire-01', 'Fireball', 'Offensive', 'Fire', 'basic', 35, 20, 3, [0.70, 0.85, 0.30, 0.50, 0.50], 'Hurl a ball of fire', 'Ability.Fire.Fireball'),
  sa('off-fire-02', 'Fire Storm', 'Offensive', 'Fire', 'advanced', 80, 45, 12, [0.80, 0.60, 0.90, 0.25, 0.20], 'Rain fire over an area', 'Ability.Fire.Storm'),
  sa('off-fire-03', 'Meteor Strike', 'Offensive', 'Fire', 'ultimate', 150, 70, 20, [0.95, 0.70, 0.85, 0.15, 0.10], 'Call down a devastating meteor', 'Ability.Fire.Meteor'),
  sa('off-fire-04', 'Blazing Slash', 'Offensive', 'Fire', 'basic', 25, 10, 1.5, [0.50, 0.20, 0.10, 0.85, 0.70], 'Fire-infused melee swing', 'Ability.Fire.BlazingSlash'),
  sa('off-fire-05', 'Flame Lance', 'Offensive', 'Fire', 'advanced', 55, 30, 6, [0.75, 0.90, 0.15, 0.40, 0.35], 'Piercing fire beam', 'Ability.Fire.Lance'),
  // ── Offensive: Ice (5) ──
  sa('off-ice-01', 'Ice Shard', 'Offensive', 'Ice', 'basic', 28, 15, 2, [0.55, 0.80, 0.10, 0.70, 0.65], 'Launch a shard of ice', 'Ability.Ice.Shard'),
  sa('off-ice-02', 'Frost Nova', 'Offensive', 'Ice', 'basic', 40, 25, 8, [0.60, 0.15, 0.80, 0.30, 0.40], 'Freeze enemies around you', 'Ability.Ice.FrostNova'),
  sa('off-ice-03', 'Blizzard', 'Offensive', 'Ice', 'advanced', 90, 50, 15, [0.85, 0.55, 0.95, 0.20, 0.15], 'Devastating ice storm', 'Ability.Ice.Blizzard'),
  sa('off-ice-04', 'Glacial Spike', 'Offensive', 'Ice', 'advanced', 65, 35, 5, [0.75, 0.75, 0.20, 0.50, 0.40], 'Giant ice spike eruption', 'Ability.Ice.GlacialSpike'),
  sa('off-ice-05', 'Frozen Orb', 'Offensive', 'Ice', 'advanced', 45, 30, 7, [0.65, 0.70, 0.60, 0.40, 0.35], 'Slow-moving orb of frost', 'Ability.Ice.FrozenOrb'),
  // ── Offensive: Lightning (4) ──
  sa('off-ltn-01', 'Lightning Bolt', 'Offensive', 'Lightning', 'basic', 30, 18, 2.5, [0.60, 0.90, 0.05, 0.90, 0.55], 'Instant bolt of lightning', 'Ability.Lightning.Bolt'),
  sa('off-ltn-02', 'Chain Lightning', 'Offensive', 'Lightning', 'advanced', 55, 35, 8, [0.65, 0.80, 0.70, 0.60, 0.30], 'Lightning chains between foes', 'Ability.Lightning.Chain'),
  sa('off-ltn-03', 'Thunderstrike', 'Offensive', 'Lightning', 'advanced', 70, 40, 10, [0.80, 0.50, 0.55, 0.45, 0.25], 'Ground-targeted lightning', 'Ability.Lightning.Thunderstrike'),
  sa('off-ltn-04', 'Storm Call', 'Offensive', 'Lightning', 'ultimate', 120, 60, 18, [0.90, 0.40, 0.85, 0.20, 0.10], 'Summon a thunderstorm', 'Ability.Lightning.StormCall'),
  // ── Offensive: Shadow (4) ──
  sa('off-shd-01', 'Shadow Strike', 'Offensive', 'Shadow', 'basic', 32, 15, 2, [0.65, 0.25, 0.05, 0.85, 0.60], 'Strike from the shadows', 'Ability.Shadow.Strike'),
  sa('off-shd-02', 'Dark Pulse', 'Offensive', 'Shadow', 'advanced', 60, 35, 7, [0.70, 0.50, 0.65, 0.40, 0.30], 'Wave of dark energy', 'Ability.Shadow.DarkPulse'),
  sa('off-shd-03', 'Soul Drain', 'Offensive', 'Shadow', 'advanced', 45, 25, 5, [0.55, 0.40, 0.10, 0.50, 0.55], 'Drain life from enemies', 'Ability.Shadow.SoulDrain'),
  sa('off-shd-04', 'Void Blast', 'Offensive', 'Shadow', 'advanced', 75, 40, 9, [0.80, 0.65, 0.45, 0.35, 0.25], 'Blast of void energy', 'Ability.Shadow.VoidBlast'),
  // ── Offensive: Physical (5) ──
  sa('off-phy-01', 'Melee Attack', 'Offensive', 'Physical', 'basic', 20, 0, 0.5, [0.40, 0.15, 0.05, 0.95, 0.90], 'Basic melee swing', 'Ability.Melee.LightAttack'),
  sa('off-phy-02', 'Heavy Attack', 'Offensive', 'Physical', 'basic', 35, 0, 0.9, [0.65, 0.20, 0.10, 0.60, 0.85], 'Powerful melee strike', 'Ability.Melee.HeavyAttack'),
  sa('off-phy-03', 'Dash Strike', 'Offensive', 'Physical', 'basic', 40, 25, 5, [0.60, 0.55, 0.05, 0.80, 0.45], 'Dash forward and strike', 'Ability.DashStrike'),
  sa('off-phy-04', 'Ground Slam', 'Offensive', 'Physical', 'advanced', 50, 30, 6, [0.70, 0.20, 0.70, 0.35, 0.40], 'Slam the ground with a shockwave', 'Ability.GroundSlam'),
  sa('off-phy-05', 'Cleave', 'Offensive', 'Physical', 'basic', 30, 10, 1, [0.55, 0.25, 0.40, 0.75, 0.70], 'Wide sweeping attack', 'Ability.Melee.Cleave'),
  // ── Offensive: Holy (3) ──
  sa('off-hly-01', 'Smite', 'Offensive', 'Holy', 'basic', 30, 20, 3, [0.60, 0.80, 0.15, 0.55, 0.50], 'Strike with divine power', 'Ability.Holy.Smite'),
  sa('off-hly-02', 'Divine Hammer', 'Offensive', 'Holy', 'advanced', 55, 35, 8, [0.75, 0.30, 0.50, 0.40, 0.35], 'Summon a hammer of light', 'Ability.Holy.DivineHammer'),
  sa('off-hly-03', 'Sacred Arrow', 'Offensive', 'Holy', 'advanced', 48, 28, 4, [0.65, 0.95, 0.05, 0.65, 0.45], 'Holy arrow seeking foes', 'Ability.Holy.SacredArrow'),
  // ── Defensive (12) ──
  sa('def-phy-01', 'Parry', 'Defensive', 'Physical', 'basic', 0, 0, 1.5, [0.00, 0.00, 0.00, 0.95, 0.90], 'Deflect incoming melee attack', 'Ability.Melee.Parry'),
  sa('def-phy-02', 'Block', 'Defensive', 'Physical', 'basic', 0, 5, 0.5, [0.00, 0.00, 0.00, 0.90, 0.80], 'Raise shield to block damage', 'Ability.Shield.Block'),
  sa('def-phy-03', 'Dodge', 'Defensive', 'Physical', 'basic', 0, 0, 1, [0.00, 0.00, 0.00, 0.95, 0.85], 'Quick evasive roll', 'Ability.Dodge'),
  sa('def-ice-01', 'Ice Shield', 'Defensive', 'Ice', 'basic', 0, 25, 15, [0.00, 0.00, 0.20, 0.30, 0.40], 'Shield of ice absorbs damage', 'Ability.Ice.Shield'),
  sa('def-ice-02', 'Frost Armor', 'Defensive', 'Ice', 'advanced', 0, 35, 20, [0.00, 0.00, 0.10, 0.25, 0.35], 'Encase yourself in frost armor', 'Ability.Ice.FrostArmor'),
  sa('def-fire-01', 'Fire Ward', 'Defensive', 'Fire', 'basic', 0, 20, 12, [0.00, 0.00, 0.15, 0.30, 0.45], 'Ward absorbing fire damage', 'Ability.Fire.Ward'),
  sa('def-fire-02', 'Flame Cloak', 'Defensive', 'Fire', 'advanced', 10, 30, 18, [0.15, 0.00, 0.30, 0.25, 0.30], 'Cloak of fire damages melee attackers', 'Ability.Fire.Cloak'),
  sa('def-shd-01', 'Shadow Cloak', 'Defensive', 'Shadow', 'basic', 0, 20, 10, [0.00, 0.00, 0.00, 0.70, 0.55], 'Become harder to hit', 'Ability.Shadow.Cloak'),
  sa('def-shd-02', 'Phase Shift', 'Defensive', 'Shadow', 'advanced', 0, 30, 15, [0.00, 0.00, 0.00, 0.80, 0.40], 'Phase through attacks briefly', 'Ability.Shadow.PhaseShift'),
  sa('def-hly-01', 'Holy Shield', 'Defensive', 'Holy', 'basic', 0, 25, 14, [0.00, 0.00, 0.20, 0.35, 0.40], 'Divine shield absorbing damage', 'Ability.Holy.Shield'),
  sa('def-hly-02', 'Sanctum', 'Defensive', 'Holy', 'advanced', 0, 40, 25, [0.00, 0.00, 0.60, 0.20, 0.25], 'Create a protective sanctuary', 'Ability.Holy.Sanctum'),
  sa('def-arc-01', 'Mana Barrier', 'Defensive', 'Arcane', 'advanced', 0, 40, 20, [0.00, 0.00, 0.15, 0.25, 0.30], 'Convert mana to absorb damage', 'Ability.Arcane.ManaBarrier'),
  // ── Utility (13) ──
  sa('utl-phy-01', 'War Cry', 'Utility', 'Physical', 'basic', 0, 15, 25, [0.00, 0.00, 0.40, 0.50, 0.55], 'Buff allies and debuff enemies', 'Ability.WarCry'),
  sa('utl-phy-02', 'Grapple', 'Utility', 'Physical', 'basic', 10, 10, 4, [0.15, 0.50, 0.00, 0.70, 0.60], 'Pull an enemy closer', 'Ability.Melee.Grapple'),
  sa('utl-arc-01', 'Blink', 'Utility', 'Arcane', 'basic', 0, 20, 5, [0.00, 0.00, 0.00, 0.95, 0.60], 'Teleport a short distance', 'Ability.Arcane.Blink'),
  sa('utl-arc-02', 'Haste', 'Utility', 'Arcane', 'basic', 0, 15, 20, [0.00, 0.00, 0.00, 0.80, 0.55], 'Increase movement and attack speed', 'Ability.Arcane.Haste'),
  sa('utl-arc-03', 'Dispel', 'Utility', 'Arcane', 'advanced', 0, 25, 8, [0.00, 0.60, 0.30, 0.60, 0.45], 'Remove magical effects', 'Ability.Arcane.Dispel'),
  sa('utl-shd-01', 'Mind Trick', 'Utility', 'Shadow', 'advanced', 0, 35, 18, [0.00, 0.60, 0.00, 0.40, 0.30], 'Confuse a target', 'Ability.Force.MindTrick'),
  sa('utl-shd-02', 'Stealth', 'Utility', 'Shadow', 'basic', 0, 20, 15, [0.00, 0.00, 0.00, 0.60, 0.55], 'Become invisible briefly', 'Ability.Shadow.Stealth'),
  sa('utl-nat-01', 'Trap', 'Utility', 'Nature', 'basic', 15, 15, 8, [0.20, 0.00, 0.20, 0.30, 0.60], 'Place a trap that snares enemies', 'Ability.Nature.Trap'),
  sa('utl-nat-02', 'Lure', 'Utility', 'Nature', 'basic', 0, 10, 6, [0.00, 0.80, 0.00, 0.50, 0.70], 'Attract enemies to a point', 'Ability.Nature.Lure'),
  sa('utl-nat-03', 'Scout Drone', 'Utility', 'Nature', 'advanced', 0, 20, 30, [0.00, 0.95, 0.00, 0.30, 0.40], 'Deploy a scouting drone', 'Ability.Nature.Scout'),
  sa('utl-ltn-01', 'Overcharge', 'Utility', 'Lightning', 'advanced', 0, 30, 20, [0.00, 0.00, 0.10, 0.50, 0.35], 'Supercharge your next ability', 'Ability.Lightning.Overcharge'),
  sa('utl-hly-01', 'Purify', 'Utility', 'Holy', 'basic', 0, 20, 10, [0.00, 0.40, 0.20, 0.50, 0.50], 'Remove debuffs from allies', 'Ability.Holy.Purify'),
  sa('utl-hly-02', 'Beacon', 'Utility', 'Holy', 'advanced', 0, 30, 25, [0.00, 0.00, 0.50, 0.20, 0.35], 'Place a healing beacon', 'Ability.Holy.Beacon'),
  // ── Passive (12) ──
  sa('pas-phy-01', 'Critical Mastery', 'Passive', 'Physical', 'basic', 0, 0, 0, [0.30, 0.00, 0.00, 0.00, 0.90], 'Increase crit chance and damage', 'Passive.CritMastery'),
  sa('pas-phy-02', 'Armor Boost', 'Passive', 'Physical', 'basic', 0, 0, 0, [0.00, 0.00, 0.00, 0.00, 0.85], 'Increase armor rating', 'Passive.ArmorBoost'),
  sa('pas-phy-03', 'Lifesteal', 'Passive', 'Physical', 'advanced', 0, 0, 0, [0.20, 0.00, 0.00, 0.00, 0.80], 'Recover HP on hit', 'Passive.Lifesteal'),
  sa('pas-arc-01', 'Mana Regen', 'Passive', 'Arcane', 'basic', 0, 0, 0, [0.00, 0.00, 0.00, 0.00, 0.95], 'Increase mana regeneration', 'Passive.ManaRegen'),
  sa('pas-arc-02', 'Spell Echo', 'Passive', 'Arcane', 'advanced', 0, 0, 0, [0.15, 0.00, 0.00, 0.20, 0.70], 'Chance to cast spells twice', 'Passive.SpellEcho'),
  sa('pas-arc-03', 'Cooldown Mastery', 'Passive', 'Arcane', 'advanced', 0, 0, 0, [0.00, 0.00, 0.00, 0.30, 0.80], 'Reduce all cooldowns', 'Passive.CooldownMastery'),
  sa('pas-nat-01', 'Health Regen', 'Passive', 'Nature', 'basic', 0, 0, 0, [0.00, 0.00, 0.00, 0.00, 0.90], 'Passive health regeneration', 'Passive.HealthRegen'),
  sa('pas-nat-02', 'Thorns', 'Passive', 'Nature', 'basic', 5, 0, 0, [0.10, 0.00, 0.00, 0.00, 0.85], 'Reflect damage to melee attackers', 'Passive.Thorns'),
  sa('pas-fire-01', 'Burning Soul', 'Passive', 'Fire', 'advanced', 0, 0, 0, [0.25, 0.00, 0.15, 0.00, 0.75], 'Fire abilities deal more damage', 'Passive.BurningSoul'),
  sa('pas-ice-01', 'Frost Aura', 'Passive', 'Ice', 'advanced', 0, 0, 0, [0.05, 0.00, 0.30, 0.00, 0.80], 'Slow nearby enemies', 'Passive.FrostAura'),
  sa('pas-shd-01', 'Shadow Step', 'Passive', 'Shadow', 'basic', 0, 0, 0, [0.00, 0.00, 0.00, 0.40, 0.85], 'Move faster while in stealth', 'Passive.ShadowStep'),
  sa('pas-hly-01', 'Healing Touch', 'Passive', 'Holy', 'basic', 0, 0, 0, [0.00, 0.00, 0.00, 0.00, 0.90], 'Increase healing received', 'Passive.HealingTouch'),
  // ── Ultimate (6) ──
  sa('ult-fire-01', 'Apocalypse', 'Ultimate', 'Fire', 'ultimate', 200, 80, 60, [1.00, 0.50, 1.00, 0.10, 0.05], 'Devastating fire apocalypse', 'Ability.Fire.Apocalypse'),
  sa('ult-ice-01', 'Absolute Zero', 'Ultimate', 'Ice', 'ultimate', 180, 75, 55, [0.95, 0.40, 0.95, 0.10, 0.05], 'Freeze everything in range', 'Ability.Ice.AbsoluteZero'),
  sa('ult-ltn-01', 'Thundergods Wrath', 'Ultimate', 'Lightning', 'ultimate', 160, 70, 50, [0.90, 1.00, 0.80, 0.15, 0.10], 'Call down divine lightning', 'Ability.Lightning.ThundergodWrath'),
  sa('ult-shd-01', 'Death Field', 'Ultimate', 'Shadow', 'ultimate', 240, 90, 65, [1.00, 0.35, 0.85, 0.05, 0.03], 'Create a field of death', 'Ability.Force.DeathField'),
  sa('ult-hly-01', 'Divine Intervention', 'Ultimate', 'Holy', 'ultimate', 0, 100, 120, [0.00, 0.00, 1.00, 0.05, 0.02], 'Heal and protect all allies', 'Ability.Holy.DivineIntervention'),
  sa('ult-arc-01', 'Time Stop', 'Ultimate', 'Arcane', 'ultimate', 0, 85, 90, [0.00, 0.00, 1.00, 0.05, 0.03], 'Freeze time for all enemies', 'Ability.Arcane.TimeStop'),
  // ── Force / Star Wars arena duel ──
  sa('off-arc-fp', 'Force Push', 'Offensive', 'Arcane', 'advanced', 15, 20, 5, [0.30, 0.60, 0.45, 0.70, 0.70], 'Telekinetic shove: knocks the target back (physics launch) and deals light damage. Bound to key 1; realized in UE as UGA_ForcePush + UGE_Cooldown_ForcePush.', 'Ability.ForcePush'),
];
