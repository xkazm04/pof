/**
 * Battle state (plain JSON, schema-checked when it comes back from a save), the commands that
 * drive it, and the typed events a step reports. State references content by id; it holds no
 * function and no derived table, so a JSON round-trip of any state is the same state.
 */
import { z } from 'zod';
import { Id, ModStatSchema, RowSchema, TimingKindSchema } from './content.ts';

export const BATTLE_STATE_V = 1 as const;

export const GradeSchema = z.enum(['perfect', 'clean', 'miss']);
export type Grade = z.infer<typeof GradeSchema>;

export const SideSchema = z.enum(['allies', 'foes']);
export type Side = z.infer<typeof SideSchema>;

const Int = z.number().int();

export const UnitStateSchema = z.strictObject({
  /** Instance id: `a0`, `f1`, `s3` (spawned). */
  uid: z.string().regex(/^[afs][0-9]{1,4}$/),
  /** The unit definition id in content. */
  def: Id,
  side: SideSchema,
  hp: Int.min(0),
  mp: Int.min(0),
  row: RowSchema,
  lane: Int.min(0).max(7),
  /** True once the unit has been reported defeated. */
  down: z.boolean(),
  turns: Int.min(0),
  statuses: z.array(z.strictObject({ id: Id, turns: Int.min(1), source: z.string() })),
  mods: z.array(z.strictObject({ stat: ModStatSchema, amount: Int, turns: Int.min(1).optional() })),
});
export type UnitState = z.infer<typeof UnitStateSchema>;

export const ActionSchema = z.strictObject({ actor: z.string(), skill: Id, targets: z.array(z.string()) });
export type Action = z.infer<typeof ActionSchema>;

export const TimingStateSchema = z.strictObject({
  kind: TimingKindSchema,
  openFrame: Int.min(0),
  impactFrame: Int.min(0),
  perfect: Int.min(0),
  /** The clean half-width in force (Assist already applied). */
  clean: Int.min(0),
});
export type TimingState = z.infer<typeof TimingStateSchema>;

export const PhaseSchema = z.enum(['command', 'intent', 'timing', 'ended']);
export type BattlePhase = z.infer<typeof PhaseSchema>;

export const WinnerSchema = z.enum(['allies', 'foes', 'none']);
export type Winner = z.infer<typeof WinnerSchema>;

export const BattleStateSchema = z.strictObject({
  v: z.literal(BATTLE_STATE_V),
  battleId: Id,
  seed: Int.min(0).max(4294967295),
  rng: z.strictObject({ seed: Int.min(0).max(4294967295), n: Int.min(0) }),
  assist: z.boolean(),
  frame: Int.min(0),
  round: Int.min(0),
  /** Turns taken so far, both sides. */
  turn: Int.min(0),
  phase: PhaseSchema,
  units: z.array(UnitStateSchema).min(2),
  /** Uids still to act this round, in order. */
  queue: z.array(z.string()),
  /** The unit whose turn it is. */
  active: z.string().optional(),
  /** A foe's chosen action, shown from the start of its turn until the turn ends. */
  intent: ActionSchema.optional(),
  /** The action under way (during `timing`). */
  action: ActionSchema.optional(),
  /** `intent` phase: the frame the foe's action starts. */
  resumeAt: Int.min(0).optional(),
  timing: TimingStateSchema.optional(),
  winner: WinnerSchema.optional(),
  /** Units spawned so far (names the next `s<n>` uid). */
  spawned: Int.min(0),
});
export type BattleState = z.infer<typeof BattleStateSchema>;

/* ----------------------------------------------------------------- commands */

export const CommandSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('choose'), actor: z.string(), skill: z.string(), targets: z.array(z.string()) }),
  /** A timed press, stamped in sim frames by the input layer from the event's own timestamp. */
  z.strictObject({ kind: z.literal('press'), frame: Int.min(0) }),
  z.strictObject({ kind: z.literal('tick'), frames: Int.min(0).max(1_000_000) }),
]);
export type Command = z.infer<typeof CommandSchema>;

/* ------------------------------------------------------------------- events */

export type BattleEvent =
  | { kind: 'battleStart'; battleId: string; seed: number }
  | { kind: 'roundStart'; round: number }
  | { kind: 'turnStart'; actor: string; round: number; turn: number }
  | { kind: 'turnSkipped'; actor: string; reason: 'status' | 'no-usable-skill' }
  | { kind: 'intent'; actor: string; skill: string; targets: string[]; resumeAt: number }
  | { kind: 'actionStart'; actor: string; skill: string; targets: string[] }
  | {
      kind: 'timingWindowOpen';
      actor: string;
      skill: string;
      timing: 'attack' | 'defend';
      openFrame: number;
      impactFrame: number;
      perfect: number;
      clean: number;
    }
  | { kind: 'timingGraded'; actor: string; skill: string; timing: 'attack' | 'defend'; grade: Grade; pressFrame?: number; delta?: number }
  | { kind: 'damage'; source: string; target: string; amount: number; element?: string; grade?: Grade }
  | { kind: 'heal'; source: string; target: string; amount: number }
  | { kind: 'statusApplied'; source: string; target: string; status: string; turns: number }
  | { kind: 'statusResisted'; source: string; target: string; status: string }
  | { kind: 'statusExpired'; target: string; status: string }
  | { kind: 'statModified'; target: string; stat: string; amount: number; turns?: number }
  | { kind: 'modExpired'; target: string; stat: string }
  | { kind: 'moved'; target: string; row: 'front' | 'back'; lane: number }
  | { kind: 'spawned'; unit: string; def: string; side: Side }
  | { kind: 'spawnRefused'; def: string; side: Side; reason: string }
  | { kind: 'hookFailed'; id: string; message: string }
  /** Free-form event a game hook emits for its own presentation. */
  | { kind: 'custom'; type: string; data?: unknown }
  | { kind: 'defeated'; unit: string }
  | { kind: 'battleEnd'; winner: Winner; rounds: number; turns: number }
  | { kind: 'refused'; command: string; reason: string };

export type BattleEventKind = BattleEvent['kind'];
