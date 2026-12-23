import { STATUS_WARNING, STATUS_ERROR, ACCENT_VIOLET, ACCENT_CYAN } from '@/lib/chart-colors';
import type { AnimAssetEntry } from '@/types/pof-bridge';

export const ACCENT = ACCENT_VIOLET;

/* ── Montage category types ───────────────────────────────────────────────── */

export type MontageCategory = 'Attack' | 'Dodge' | 'HitReact' | 'Death' | 'Idle' | 'Locomotion' | 'Ability' | 'Emote';

export interface MontageEntry {
  id: string;
  name: string;
  category: MontageCategory;
  totalFrames: number;
  fps: number;
  memorySizeMB: number;
  hasRootMotion: boolean;
  blendInTime: number;
}

function m(id: string, name: string, category: MontageCategory, totalFrames: number, fps: number, memorySizeMB: number, hasRootMotion: boolean, blendInTime: number): MontageEntry {
  return { id, name, category, totalFrames, fps, memorySizeMB, hasRootMotion, blendInTime };
}

export const ALL_MONTAGES: MontageEntry[] = [
  // Attack (20)
  m('atk-combo1', 'AM_Combo1', 'Attack', 30, 30, 1.2, true, 0.05),
  m('atk-combo2', 'AM_Combo2', 'Attack', 36, 30, 1.3, true, 0.05),
  m('atk-combo3', 'AM_Combo3', 'Attack', 45, 30, 1.5, true, 0.08),
  m('atk-heavy', 'AM_HeavyAttack', 'Attack', 50, 30, 1.8, true, 0.08),
  m('atk-uppercut', 'AM_Uppercut', 'Attack', 28, 30, 1.1, true, 0.05),
  m('atk-spin', 'AM_SpinSlash', 'Attack', 40, 30, 1.6, true, 0.06),
  m('atk-thrust', 'AM_Thrust', 'Attack', 32, 30, 1.2, true, 0.05),
  m('atk-slam', 'AM_GroundSlam', 'Attack', 55, 30, 2.0, true, 0.10),
  m('atk-leapstrike', 'AM_LeapStrike', 'Attack', 48, 30, 1.9, true, 0.08),
  m('atk-backstab', 'AM_Backstab', 'Attack', 35, 30, 1.4, true, 0.05),
  m('atk-riposte', 'AM_Riposte', 'Attack', 38, 30, 1.3, true, 0.06),
  m('atk-parry', 'AM_ParryStrike', 'Attack', 25, 30, 1.0, false, 0.04),
  m('atk-charge', 'AM_ChargedSwing', 'Attack', 60, 30, 2.2, true, 0.12),
  m('atk-dualslash', 'AM_DualSlash', 'Attack', 34, 30, 1.4, true, 0.05),
  m('atk-kick', 'AM_RoundKick', 'Attack', 22, 30, 0.9, true, 0.04),
  m('atk-pommel', 'AM_PommelStrike', 'Attack', 20, 30, 0.8, false, 0.03),
  m('atk-cleave', 'AM_Cleave', 'Attack', 42, 30, 1.7, true, 0.07),
  m('atk-sweeplow', 'AM_LowSweep', 'Attack', 30, 30, 1.2, true, 0.05),
  m('atk-aerial', 'AM_AerialSlash', 'Attack', 50, 30, 2.1, true, 0.10),
  m('atk-execute', 'AM_Execute', 'Attack', 70, 30, 2.8, true, 0.15),

  // Dodge (12)
  m('dodge-fwd', 'AM_DodgeFwd', 'Dodge', 15, 30, 0.6, true, 0.03),
  m('dodge-back', 'AM_DodgeBack', 'Dodge', 15, 30, 0.6, true, 0.03),
  m('dodge-left', 'AM_DodgeLeft', 'Dodge', 15, 30, 0.6, true, 0.03),
  m('dodge-right', 'AM_DodgeRight', 'Dodge', 15, 30, 0.6, true, 0.03),
  m('dodge-roll', 'AM_DodgeRoll', 'Dodge', 24, 30, 0.9, true, 0.04),
  m('dodge-slide', 'AM_SlideEvade', 'Dodge', 20, 30, 0.7, true, 0.03),
  m('dodge-sprint', 'AM_SprintDodge', 'Dodge', 18, 30, 0.7, true, 0.04),
  m('dodge-aerial', 'AM_AerialDodge', 'Dodge', 22, 30, 0.8, true, 0.05),
  m('dodge-backstep', 'AM_Backstep', 'Dodge', 12, 30, 0.5, true, 0.02),
  m('dodge-sidestep-l', 'AM_SidestepL', 'Dodge', 10, 30, 0.4, true, 0.02),
  m('dodge-sidestep-r', 'AM_SidestepR', 'Dodge', 10, 30, 0.4, true, 0.02),
  m('dodge-iframes', 'AM_IFrameDodge', 'Dodge', 16, 30, 0.6, true, 0.03),

  // HitReact (10)
  m('hit-light', 'AM_HitReactLight', 'HitReact', 12, 30, 0.4, false, 0.0),
  m('hit-heavy', 'AM_HitReactHeavy', 'HitReact', 18, 30, 0.6, false, 0.0),
  m('hit-stagger', 'AM_Stagger', 'HitReact', 24, 30, 0.8, true, 0.0),
  m('hit-knockback', 'AM_Knockback', 'HitReact', 30, 30, 1.0, true, 0.0),
  m('hit-knockdown', 'AM_Knockdown', 'HitReact', 40, 30, 1.3, true, 0.0),
  m('hit-launch', 'AM_Launch', 'HitReact', 35, 30, 1.2, true, 0.0),
  m('hit-block', 'AM_BlockImpact', 'HitReact', 10, 30, 0.3, false, 0.0),
  m('hit-parried', 'AM_Parried', 'HitReact', 20, 30, 0.7, false, 0.0),
  m('hit-guardbreak', 'AM_GuardBreak', 'HitReact', 28, 30, 0.9, false, 0.0),
  m('hit-stumble', 'AM_Stumble', 'HitReact', 16, 30, 0.5, true, 0.0),

  // Death (6)
  m('death-fwd', 'AM_DeathFwd', 'Death', 45, 30, 1.5, true, 0.0),
  m('death-back', 'AM_DeathBack', 'Death', 45, 30, 1.5, true, 0.0),
  m('death-left', 'AM_DeathLeft', 'Death', 40, 30, 1.3, true, 0.0),
  m('death-right', 'AM_DeathRight', 'Death', 40, 30, 1.3, true, 0.0),
  m('death-explode', 'AM_DeathExplode', 'Death', 55, 30, 2.0, true, 0.0),
  m('death-dissolve', 'AM_DeathDissolve', 'Death', 60, 30, 1.8, false, 0.0),

  // Idle (8)
  m('idle-default', 'AM_IdleDefault', 'Idle', 90, 30, 0.8, false, 0.10),
  m('idle-combat', 'AM_IdleCombat', 'Idle', 60, 30, 0.6, false, 0.08),
  m('idle-tired', 'AM_IdleTired', 'Idle', 120, 30, 1.0, false, 0.10),
  m('idle-fidget1', 'AM_IdleFidget1', 'Idle', 90, 30, 0.7, false, 0.10),
  m('idle-fidget2', 'AM_IdleFidget2', 'Idle', 80, 30, 0.6, false, 0.10),
  m('idle-sheathe', 'AM_IdleSheathe', 'Idle', 45, 30, 0.5, false, 0.08),
  m('idle-draw', 'AM_IdleDraw', 'Idle', 40, 30, 0.5, false, 0.06),
  m('idle-lookback', 'AM_IdleLookBack', 'Idle', 60, 30, 0.5, false, 0.10),

  // Locomotion (10)
  m('loco-walk', 'AM_Walk', 'Locomotion', 30, 30, 0.8, true, 0.05),
  m('loco-run', 'AM_Run', 'Locomotion', 24, 30, 0.9, true, 0.05),
  m('loco-sprint', 'AM_Sprint', 'Locomotion', 20, 30, 1.0, true, 0.05),
  m('loco-crouch', 'AM_CrouchWalk', 'Locomotion', 36, 30, 0.7, true, 0.06),
  m('loco-jump', 'AM_Jump', 'Locomotion', 25, 30, 0.8, true, 0.04),
  m('loco-land', 'AM_Land', 'Locomotion', 12, 30, 0.4, false, 0.03),
  m('loco-fall', 'AM_Fall', 'Locomotion', 30, 30, 0.5, false, 0.0),
  m('loco-climb', 'AM_Climb', 'Locomotion', 40, 30, 1.2, true, 0.08),
  m('loco-swim', 'AM_Swim', 'Locomotion', 36, 30, 1.0, true, 0.06),
  m('loco-slide', 'AM_Slide', 'Locomotion', 18, 30, 0.6, true, 0.04),

  // Ability (12)
  m('abl-forcepush', 'AM_ForcePush', 'Ability', 25, 30, 1.1, false, 0.10),
  m('abl-saberthrow', 'AM_SaberThrow', 'Ability', 40, 30, 1.5, false, 0.15),
  m('abl-lightning', 'AM_ForceLightning', 'Ability', 60, 30, 2.0, false, 0.20),
  m('abl-heal', 'AM_ForceHeal', 'Ability', 45, 30, 1.2, false, 0.25),
  m('abl-shield', 'AM_ForceShield', 'Ability', 30, 30, 1.0, false, 0.10),
  m('abl-teleport', 'AM_Teleport', 'Ability', 20, 30, 0.8, false, 0.05),
  m('abl-mindtrick', 'AM_MindTrick', 'Ability', 35, 30, 1.1, false, 0.12),
  m('abl-choke', 'AM_ForceChoke', 'Ability', 50, 30, 1.4, false, 0.15),
  m('abl-pull', 'AM_ForcePull', 'Ability', 22, 30, 0.9, false, 0.08),
  m('abl-wave', 'AM_ForceWave', 'Ability', 35, 30, 1.3, true, 0.10),
  m('abl-meteor', 'AM_MeteorStrike', 'Ability', 65, 30, 2.5, true, 0.15),
  m('abl-summon', 'AM_SummonCompanion', 'Ability', 55, 30, 1.8, false, 0.20),

  // Emote (8)
  m('emote-wave', 'AM_EmoteWave', 'Emote', 60, 30, 0.5, false, 0.10),
  m('emote-bow', 'AM_EmoteBow', 'Emote', 50, 30, 0.4, false, 0.10),
  m('emote-cheer', 'AM_EmoteCheer', 'Emote', 70, 30, 0.6, false, 0.10),
  m('emote-sit', 'AM_EmoteSit', 'Emote', 90, 30, 0.7, false, 0.15),
  m('emote-dance', 'AM_EmoteDance', 'Emote', 120, 30, 0.9, false, 0.10),
  m('emote-taunt', 'AM_EmoteTaunt', 'Emote', 60, 30, 0.5, false, 0.10),
  m('emote-point', 'AM_EmotePoint', 'Emote', 40, 30, 0.3, false, 0.08),
  m('emote-salute', 'AM_EmoteSalute', 'Emote', 45, 30, 0.4, false, 0.10),
];

/* ── State machine nodes ───────────────────────────────────────────────────── */

export interface StateNode {
  name: string;
  featureName: string;
  ref: string;
  transitions: { to: string; label: string }[];
}

export const STATE_NODES: StateNode[] = [
  // Movement
  { name: 'Locomotion', featureName: 'Locomotion Blend Space', ref: 'BS_Locomotion1D',
    transitions: [{ to: 'Attacking', label: 'Input.Attack' }, { to: 'Dodging', label: 'Input.Dodge' }, { to: 'HitReact', label: 'State.Hit' }, { to: 'Death', label: 'bIsDead' }, { to: 'Sprinting', label: 'Input.Sprint' }, { to: 'CastingAbility', label: 'Input.Ability' }] },
  { name: 'Dodging', featureName: 'Root motion toggle', ref: 'AM_Dodge',
    transitions: [{ to: 'Locomotion', label: 'Montage ends' }, { to: 'Attacking', label: 'Cancel window' }] },
  { name: 'Sprinting', featureName: 'Sprint movement', ref: 'BS_Sprint',
    transitions: [{ to: 'Locomotion', label: 'Release sprint' }, { to: 'Sliding', label: 'Input.Crouch' }, { to: 'Attacking', label: 'Input.Attack' }] },
  { name: 'Crouching', featureName: 'Crouch movement', ref: 'BS_Crouch',
    transitions: [{ to: 'Locomotion', label: 'Release crouch' }, { to: 'Attacking', label: 'Input.Attack' }] },
  { name: 'Jumping', featureName: 'Jump system', ref: 'AM_Jump',
    transitions: [{ to: 'Falling', label: 'Apex reached' }, { to: 'Attacking', label: 'Input.Attack' }] },
  { name: 'Falling', featureName: 'Fall handling', ref: 'BS_Fall',
    transitions: [{ to: 'Landing', label: 'Ground hit' }, { to: 'HitReact', label: 'State.Hit' }] },
  { name: 'Landing', featureName: 'Land recovery', ref: 'AM_Land',
    transitions: [{ to: 'Locomotion', label: 'Recovered' }] },
  { name: 'Sliding', featureName: 'Slide movement', ref: 'AM_Slide',
    transitions: [{ to: 'Locomotion', label: 'Slide ends' }, { to: 'Crouching', label: 'Slide decel' }] },

  // Combat
  { name: 'Attacking', featureName: 'Attack montages', ref: 'AM_Melee_Combo',
    transitions: [{ to: 'Locomotion', label: 'Montage ends' }, { to: 'Dodging', label: 'Input.Dodge' }, { to: 'HitReact', label: 'State.Hit' }, { to: 'ComboFinisher', label: 'Combo.Full' }] },
  { name: 'Blocking', featureName: 'Block system', ref: 'AM_Block',
    transitions: [{ to: 'Locomotion', label: 'Release block' }, { to: 'Parrying', label: 'Perfect timing' }, { to: 'GuardBroken', label: 'Stamina depleted' }] },
  { name: 'Parrying', featureName: 'Parry system', ref: 'AM_Parry',
    transitions: [{ to: 'Attacking', label: 'Riposte window' }, { to: 'Locomotion', label: 'No riposte' }] },
  { name: 'AimingRanged', featureName: 'Ranged aim', ref: 'AO_AimOffset',
    transitions: [{ to: 'Attacking', label: 'Input.Fire' }, { to: 'Locomotion', label: 'Cancel aim' }] },
  { name: 'ChargedAttack', featureName: 'Charged attack', ref: 'AM_ChargeLoop',
    transitions: [{ to: 'Attacking', label: 'Release charge' }, { to: 'Locomotion', label: 'Cancel charge' }] },
  { name: 'ComboFinisher', featureName: 'Combo finisher', ref: 'AM_Finisher',
    transitions: [{ to: 'Locomotion', label: 'Montage ends' }] },

  // Reaction
  { name: 'HitReact', featureName: 'Animation state machine', ref: 'AM_HitReact',
    transitions: [{ to: 'Locomotion', label: 'Recover' }, { to: 'Death', label: 'HP <= 0' }, { to: 'Stagger', label: 'Heavy hit' }] },
  { name: 'Death', featureName: 'Animation state machine', ref: 'AM_Death', transitions: [] },
  { name: 'Stagger', featureName: 'Stagger system', ref: 'AM_Stagger',
    transitions: [{ to: 'Locomotion', label: 'Recover' }, { to: 'Knockdown', label: 'Poise break' }] },
  { name: 'Knockdown', featureName: 'Knockdown system', ref: 'AM_Knockdown',
    transitions: [{ to: 'Locomotion', label: 'GetUp montage' }] },
  { name: 'Knockback', featureName: 'Knockback system', ref: 'AM_Knockback',
    transitions: [{ to: 'Locomotion', label: 'Recover' }, { to: 'HitReact', label: 'Wall impact' }] },
  { name: 'Launched', featureName: 'Launch system', ref: 'AM_Launch',
    transitions: [{ to: 'Falling', label: 'Gravity takes over' }] },
  { name: 'GuardBroken', featureName: 'Guard break', ref: 'AM_GuardBreak',
    transitions: [{ to: 'Locomotion', label: 'Recover' }] },

  // Ability
  { name: 'CastingAbility', featureName: 'Ability casting', ref: 'AM_CastAbility',
    transitions: [{ to: 'Channeling', label: 'Hold cast' }, { to: 'AbilityRecovery', label: 'Instant cast' }, { to: 'HitReact', label: 'Interrupted' }] },
  { name: 'Channeling', featureName: 'Channel loop', ref: 'AM_ChannelLoop',
    transitions: [{ to: 'AbilityRecovery', label: 'Release' }, { to: 'HitReact', label: 'Interrupted' }] },
  { name: 'AbilityRecovery', featureName: 'Ability recovery', ref: 'AM_AbilityEnd',
    transitions: [{ to: 'Locomotion', label: 'Recovery ends' }] },
  { name: 'Teleporting', featureName: 'Teleport dash', ref: 'AM_Teleport',
    transitions: [{ to: 'Locomotion', label: 'Arrive' }] },

  // Social
  { name: 'Emoting', featureName: 'Emote system', ref: 'AM_Emote',
    transitions: [{ to: 'Locomotion', label: 'Cancel / end' }] },
  { name: 'Interacting', featureName: 'Interact system', ref: 'AM_Interact',
    transitions: [{ to: 'Locomotion', label: 'Interaction done' }] },
  { name: 'Sitting', featureName: 'Sit system', ref: 'AM_Sit',
    transitions: [{ to: 'Locomotion', label: 'Stand up' }] },

  // Traversal
  { name: 'Climbing', featureName: 'Climb system', ref: 'AM_Climb',
    transitions: [{ to: 'Locomotion', label: 'Reach top' }, { to: 'Falling', label: 'Let go' }] },
  { name: 'Swimming', featureName: 'Swim system', ref: 'BS_Swim',
    transitions: [{ to: 'Locomotion', label: 'Exit water' }] },
  { name: 'Vaulting', featureName: 'Vault system', ref: 'AM_Vault',
    transitions: [{ to: 'Locomotion', label: 'Vault complete' }] },
  { name: 'WallRunning', featureName: 'Wall run', ref: 'AM_WallRun',
    transitions: [{ to: 'Falling', label: 'Detach' }, { to: 'Jumping', label: 'Wall jump' }] },
];

/* ── Montage notify windows ────────────────────────────────────────────────── */

export interface NotifyWindow {
  name: string;
  color: string;
  start: number;
  width: number;
}

export interface ComboSection {
  label: string;
  duration: string;
  windows: NotifyWindow[];
}

export const COMBO_SECTIONS: ComboSection[] = [
  {
    label: 'Montage 1',
    duration: '0.45s',
    windows: [
      { name: 'ComboWindow', color: ACCENT_CYAN, start: 0.55, width: 0.3 },
      { name: 'HitDetection', color: STATUS_ERROR, start: 0.2, width: 0.25 },
      { name: 'SpawnVFX', color: STATUS_WARNING, start: 0.2, width: 0.15 },
    ],
  },
  {
    label: 'Montage 2',
    duration: '0.50s',
    windows: [
      { name: 'ComboWindow', color: ACCENT_CYAN, start: 0.5, width: 0.35 },
      { name: 'HitDetection', color: STATUS_ERROR, start: 0.18, width: 0.28 },
      { name: 'SpawnVFX', color: STATUS_WARNING, start: 0.18, width: 0.15 },
    ],
  },
  {
    label: 'Montage 3',
    duration: '0.60s',
    windows: [
      { name: 'HitDetection', color: STATUS_ERROR, start: 0.15, width: 0.35 },
      { name: 'SpawnVFX', color: STATUS_WARNING, start: 0.15, width: 0.2 },
    ],
  },
];

/* ── Asset list ────────────────────────────────────────────────────────────── */

export const ASSET_FEATURES = [
  'UARPGAnimInstance',
  'Locomotion Blend Space',
  'Attack montages',
  'Anim Notify classes',
  'Motion Warping',
  'Mixamo import & retarget pipeline',
  'Asset automation commandlet',
];

/* ── Animation budget LIMITS (targets — never a reading) ───────────────────── */

/**
 * The animation budget PoF holds a project to.
 *
 * These are TARGETS, not measurements, and the type deliberately has **no
 * `current` field**: nothing in PoF reads a live UE5 animation graph's
 * concurrent montage slots, blend depth, active IK chains or evaluated bone
 * count, and the bridge manifest (`AssetManifest.animAssets`) carries none of
 * them either. Until something measures them, a panel may render the limit and
 * must say the usage is unmeasured — it may not print a literal as a reading.
 * (It used to: `{ current: 65, target: 120 }` shipped as "65/120 bones".)
 */
export interface BudgetLimit {
  label: string;
  target: number;
  unit: string;
}

export const BUDGET_LIMITS: BudgetLimit[] = [
  { label: 'Montage Slots', target: 4, unit: '' },
  { label: 'Blend Depth', target: 8, unit: '' },
  { label: 'Active IK', target: 4, unit: '' },
  { label: 'Bone Count', target: 120, unit: '' },
];

/* ── Predictive Responsiveness Analyzer data ───────────────────────────────── */

export type AnimStateName = 'Locomotion' | 'Attacking' | 'Dodging' | 'HitReact' | 'Death';

/**
 * A montage timing DERIVED FROM A REAL SOURCE — currently the PoF bridge
 * manifest (`AnimAssetEntry.duration` and `AnimNotify.time`), both in seconds.
 *
 * There is deliberately no `fps` / `totalFrames`: the manifest carries no frame
 * rate, so any frame number here could only be invented. Absent means absent —
 * an unknown cancel window stays `undefined` rather than taking a default.
 */
export interface DerivedMontageTiming {
  name: string;
  state: AnimStateName;
  durationSec: number;
  cancelWindowStartSec?: number;
  cancelWindowEndSec?: number;
  /** Notify that opened the cancel window, when the source carried one. */
  cancelNotify?: string;
  /** Asset path the numbers were read from. */
  sourcePath: string;
}

/** Montage-name → state machine state. Ordered: the first match wins. */
const STATE_NAME_PATTERNS: { state: AnimStateName; re: RegExp }[] = [
  { state: 'Death', re: /death|dying/i },
  { state: 'HitReact', re: /hitreact|stagger|knock(back|down)|guardbreak|stumble|parried|blockimpact|launch/i },
  { state: 'Dodging', re: /dodge|roll|evade|sidestep|backstep/i },
  { state: 'Attacking', re: /attack|combo|slash|strike|thrust|swing|cleave|kick|sweep|stab|riposte|execute|finisher|uppercut|spin|pommel|parry/i },
  { state: 'Locomotion', re: /walk|run|sprint|idle|jump|land|fall|crouch|swim|climb|slide|loco/i },
];

/**
 * Classify a montage by name. Returns `null` when the name matches nothing —
 * an unrecognised montage is REPORTED as unclassified, never defaulted into a
 * state, because a wrong state would put a real duration on a wrong transition.
 */
export function stateFromMontageName(name: string): AnimStateName | null {
  for (const { state, re } of STATE_NAME_PATTERNS) if (re.test(name)) return state;
  return null;
}

/** A notify whose name marks the point a montage becomes cancellable. */
const CANCEL_NOTIFY_RE = /combo|cancel/i;

/**
 * THE combo/cancel notify rule: timingsFromManifest opens a montage's cancel
 * window on it, and lib/animation/combo-links opens a combo link's window on it.
 */
export function isComboWindowNotify(name: string): boolean {
  return CANCEL_NOTIFY_RE.test(name);
}

export type ManifestMontage = Pick<AnimAssetEntry, 'path' | 'assetType' | 'duration' | 'notifies'>;

export interface ManifestTimingRead {
  timings: DerivedMontageTiming[];
  /** How many `AnimMontage` entries the manifest carried. */
  montages: number;
  /** Montage names skipped: the manifest carried no usable duration. */
  withoutDuration: string[];
  /** Montage names skipped: the name maps to no state machine state. */
  unclassified: string[];
}

/**
 * Read montage timings out of a bridge manifest. Pure; no defaults, no
 * estimates. Anything unusable is returned in `withoutDuration` / `unclassified`
 * so the panel can say what it could not read instead of quietly dropping it.
 */
export function timingsFromManifest(assets: ManifestMontage[] | null | undefined): ManifestTimingRead {
  const montageAssets = (assets ?? []).filter((a) => a.assetType === 'AnimMontage');
  const timings: DerivedMontageTiming[] = [];
  const withoutDuration: string[] = [];
  const unclassified: string[] = [];

  for (const asset of montageAssets) {
    const name = asset.path.slice(asset.path.lastIndexOf('/') + 1);
    const duration = asset.duration;
    if (typeof duration !== 'number' || !Number.isFinite(duration) || duration <= 0) {
      withoutDuration.push(name);
      continue;
    }
    const state = stateFromMontageName(name);
    if (!state) {
      unclassified.push(name);
      continue;
    }
    const cancel = (asset.notifies ?? [])
      .filter((n) => isComboWindowNotify(n.name) && n.time >= 0 && n.time <= duration)
      .sort((a, b) => a.time - b.time)[0];

    timings.push({
      name,
      state,
      durationSec: duration,
      cancelWindowStartSec: cancel ? cancel.time : undefined,
      cancelWindowEndSec: cancel ? duration : undefined,
      cancelNotify: cancel ? cancel.name : undefined,
      sourcePath: asset.path,
    });
  }

  return { timings, montages: montageAssets.length, withoutDuration, unclassified };
}
