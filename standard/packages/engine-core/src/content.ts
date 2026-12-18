/**
 * The battle model as data. A game's content is the set of JSON files its `pof.engine-game/1`
 * manifest lists under `data`; each file may carry any of `units`, `skills`, `statuses`, `effects`
 * (named effects a skill can `ref`) and `battles`. Ids are unique across all files.
 *
 * Loading is two passes: a strict zod parse of every file, then a reference pass (skills, units,
 * statuses, named effects, hooks and hook args). Every issue names its file and a dotted path.
 * Elements are free slugs: the engine knows none of them.
 */
import { parseEngineGame } from '@pof-std/contracts';
import { z } from 'zod';
import type { HookRegistry } from './hooks.ts';
import { createHookRegistry } from './hooks.ts';
import { fail, issue, joinPath, ok, type EngineIssue, type Result } from './result.ts';

export const Id = z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}$/, 'must be a slug: [a-z0-9][a-z0-9-]{1,62}');

/** The most foes one battle may field (readable timing on a phone). */
export const MAX_FOES = 3;

export const StatsSchema = z.strictObject({
  hp: z.number().int().min(1).max(999999),
  atk: z.number().int().min(0).max(9999),
  def: z.number().int().min(0).max(9999),
  mag: z.number().int().min(0).max(9999),
  res: z.number().int().min(0).max(9999),
  spd: z.number().int().min(0).max(9999),
  /** Skill points. Omitted: 0. */
  mp: z.number().int().min(0).max(9999).optional(),
});
export type Stats = z.infer<typeof StatsSchema>;

/** The stats an effect or status may modify (not hp: that is damage and heal). */
export const ModStatSchema = z.enum(['atk', 'def', 'mag', 'res', 'spd']);
export type ModStat = z.infer<typeof ModStatSchema>;

export const RowSchema = z.enum(['front', 'back']);
export type Row = z.infer<typeof RowSchema>;

/** `targets` (default): the skill's targets. `self`: the acting unit. */
const To = z.enum(['targets', 'self']).optional();

export const DamageEffectSchema = z.strictObject({
  kind: z.literal('damage'),
  /** Percent of the scaling stat (100 = the stat itself), before defence. */
  power: z.number().positive().max(10000),
  scale: z.enum(['atk', 'mag']),
  element: Id.optional(),
  to: To,
});
export const HealEffectSchema = z.strictObject({
  kind: z.literal('heal'),
  /** Percent of the scaling stat, or flat hp when `scale` is `flat`. */
  power: z.number().positive().max(10000),
  /** Omitted: `mag`. */
  scale: z.enum(['atk', 'mag', 'flat']).optional(),
  to: To,
});
export const StatusEffectSchema = z.strictObject({
  kind: z.literal('status'),
  id: Id,
  turns: z.number().int().min(1).max(99),
  /** Percent chance to land. Omitted: always. */
  chance: z.number().int().min(1).max(100).optional(),
  to: To,
});
export const ModifyStatEffectSchema = z.strictObject({
  kind: z.literal('modifyStat'),
  stat: ModStatSchema,
  amount: z.number().int().min(-9999).max(9999),
  /** Holder's turns it lasts. Omitted: the rest of the battle. */
  turns: z.number().int().min(1).max(99).optional(),
  to: To,
});
export const MoveEffectSchema = z.strictObject({
  kind: z.literal('move'),
  row: RowSchema.optional(),
  lane: z.number().int().min(0).max(7).optional(),
  to: To,
});
export const SpawnEffectSchema = z.strictObject({
  kind: z.literal('spawn'),
  unit: Id,
  /** `own` (default): the actor's side. `opposing`: the other side. */
  side: z.enum(['own', 'opposing']).optional(),
});
export const HookEffectSchema = z.strictObject({
  kind: z.literal('hook'),
  id: Id,
  args: z.record(z.string(), z.unknown()).optional(),
  to: To,
});
export const RefEffectSchema = z.strictObject({
  kind: z.literal('ref'),
  /** A named effect from some file's `effects` table. */
  id: Id,
});

/** An effect that is not a reference: what a named effect may hold, and what skills hold after load. */
export const PrimitiveEffectSchema = z.discriminatedUnion('kind', [
  DamageEffectSchema,
  HealEffectSchema,
  StatusEffectSchema,
  ModifyStatEffectSchema,
  MoveEffectSchema,
  SpawnEffectSchema,
  HookEffectSchema,
]);
export type PrimitiveEffect = z.infer<typeof PrimitiveEffectSchema>;

export const EffectSchema = z.discriminatedUnion('kind', [
  DamageEffectSchema,
  HealEffectSchema,
  StatusEffectSchema,
  ModifyStatEffectSchema,
  MoveEffectSchema,
  SpawnEffectSchema,
  HookEffectSchema,
  RefEffectSchema,
]);
export type Effect = z.infer<typeof EffectSchema>;
export type DamageEffect = z.infer<typeof DamageEffectSchema>;
export type HealEffect = z.infer<typeof HealEffectSchema>;
export type HookEffect = z.infer<typeof HookEffectSchema>;

export const TargetSchema = z.enum(['self', 'ally', 'enemy', 'all-enemies', 'all-allies']);
export type Target = z.infer<typeof TargetSchema>;

export const TimingKindSchema = z.enum(['attack', 'defend']);
export type TimingKind = z.infer<typeof TimingKindSchema>;

/**
 * A timed press. `attack`: the acting hero presses to empower the hit. `defend`: a hero the foe's
 * skill targets presses to soften it. Windows are half-widths in frames around the impact frame,
 * which falls `leadFrames` after the window opens.
 */
export const TimingSchema = z
  .strictObject({
    kind: TimingKindSchema,
    window: z.strictObject({
      perfect: z.number().int().min(0).max(60),
      clean: z.number().int().min(0).max(120),
    }),
    leadFrames: z.number().int().min(1).max(600),
  })
  .refine((t) => t.window.perfect <= t.window.clean, {
    message: 'the perfect half-width must not exceed the clean one',
    path: ['window', 'perfect'],
  });
export type Timing = z.infer<typeof TimingSchema>;

export const SkillSchema = z.strictObject({
  id: Id,
  name: z.string().min(1).max(80),
  /** Mp spent on use. */
  cost: z.number().int().min(0).max(9999),
  target: TargetSchema,
  effects: z.array(EffectSchema).min(1, 'a skill needs at least one effect'),
  timing: TimingSchema.optional(),
});
export type SkillFile = z.infer<typeof SkillSchema>;

export const UnitSchema = z.strictObject({
  id: Id,
  name: z.string().min(1).max(80),
  stats: StatsSchema,
  skills: z.array(Id).min(1, 'a unit needs at least one skill'),
  tags: z.array(Id).optional(),
  /** Element -> damage-taken multiplier (1.5 weak, 0.5 resist, 0 immune). */
  affinities: z.record(Id, z.number().min(0).max(10)).optional(),
});
export type UnitDef = z.infer<typeof UnitSchema>;

export const StatusDefSchema = z.strictObject({
  id: Id,
  name: z.string().min(1).max(80),
  /** The holder loses its turn while this is on it. */
  skipTurn: z.boolean().optional(),
  /** Additive stat changes while the status holds. */
  mods: z.partialRecord(ModStatSchema, z.number().int().min(-9999).max(9999)).optional(),
  /** Effects run at the start of each of the holder's turns; the status's source is the actor. */
  onTurnStart: z.array(EffectSchema).optional(),
});
export type StatusFile = z.infer<typeof StatusDefSchema>;

export const NamedEffectSchema = z.strictObject({ id: Id, effect: PrimitiveEffectSchema });

const Grades = z.strictObject({
  perfect: z.number().min(0).max(10).optional(),
  clean: z.number().min(0).max(10).optional(),
  miss: z.number().min(0).max(10).optional(),
});

export const RulesSchema = z.strictObject({
  /** Defence curve constant: damage x K/(K+def). */
  defenseK: z.number().positive().max(100000).optional(),
  /** Damage spread as a fraction (0.06 = +-6 %). */
  spread: z.number().min(0).max(0.5).optional(),
  /** Frames a foe's intent shows before its action starts. */
  telegraphFrames: z.number().int().min(0).max(600).optional(),
  /** Assist multiplies the clean half-width by this (perfect never changes). */
  assistCleanScale: z.number().min(1).max(10).optional(),
  maxRounds: z.number().int().min(1).max(999).optional(),
  /** Multiplier on `atk`-scaled damage taken in the back row. */
  backRowTaken: z.number().min(0).max(10).optional(),
  maxAllies: z.number().int().min(1).max(6).optional(),
  timing: z.strictObject({ attack: Grades.optional(), defend: Grades.optional() }).optional(),
});
export type RulesFile = z.infer<typeof RulesSchema>;

export const SlotSchema = z.union([
  Id,
  z.strictObject({ unit: Id, row: RowSchema.optional(), lane: z.number().int().min(0).max(7).optional() }),
]);

export const BattleSchema = z.strictObject({
  id: Id,
  allies: z.array(SlotSchema).min(1).max(6),
  foes: z.array(SlotSchema).min(1).max(MAX_FOES, `a battle has at most ${MAX_FOES} foes`),
  arena: Id,
  rules: RulesSchema.optional(),
});
export type BattleFile = z.infer<typeof BattleSchema>;

export const ContentFileSchema = z.strictObject({
  units: z.array(UnitSchema).optional(),
  skills: z.array(SkillSchema).optional(),
  statuses: z.array(StatusDefSchema).optional(),
  effects: z.array(NamedEffectSchema).optional(),
  battles: z.array(BattleSchema).optional(),
});
export type ContentFile = z.infer<typeof ContentFileSchema>;

/* ------------------------------------------------------------------ loaded */

export interface BattleRules {
  defenseK: number;
  spread: number;
  telegraphFrames: number;
  assistCleanScale: number;
  maxRounds: number;
  backRowTaken: number;
  maxAllies: number;
  timing: Record<TimingKind, Record<'perfect' | 'clean' | 'miss', number>>;
}

export const DEFAULT_RULES: BattleRules = {
  defenseK: 100,
  spread: 0.06,
  telegraphFrames: 30,
  assistCleanScale: 2,
  maxRounds: 50,
  backRowTaken: 1,
  maxAllies: 4,
  timing: {
    attack: { perfect: 1.5, clean: 1.2, miss: 1 },
    defend: { perfect: 0.25, clean: 0.6, miss: 1 },
  },
};

export type SkillDef = Omit<SkillFile, 'effects'> & { effects: PrimitiveEffect[] };
export type StatusDef = Omit<StatusFile, 'onTurnStart'> & { onTurnStart?: PrimitiveEffect[] };
export interface SlotDef {
  unit: string;
  row: Row;
  lane: number;
}
export interface BattleDef {
  id: string;
  arena: string;
  allies: SlotDef[];
  foes: SlotDef[];
  rules: BattleRules;
}

/** Loaded, cross-checked content: refs resolved, rules filled with defaults. */
export interface Content {
  units: Record<string, UnitDef>;
  skills: Record<string, SkillDef>;
  statuses: Record<string, StatusDef>;
  battles: Record<string, BattleDef>;
  hooks: HookRegistry;
}

export interface ContentDoc {
  file: string;
  data: unknown;
}

function zodIssues(file: string, error: z.ZodError, prefix: (string | number)[] = []): EngineIssue[] {
  return error.issues.map((i) =>
    issue(joinPath(...prefix, ...i.path.map((p) => (typeof p === 'symbol' ? String(p) : p))), i.message, 'invalid', file),
  );
}

export function resolveRules(rules: RulesFile | undefined): BattleRules {
  const r = rules ?? {};
  return {
    defenseK: r.defenseK ?? DEFAULT_RULES.defenseK,
    spread: r.spread ?? DEFAULT_RULES.spread,
    telegraphFrames: r.telegraphFrames ?? DEFAULT_RULES.telegraphFrames,
    assistCleanScale: r.assistCleanScale ?? DEFAULT_RULES.assistCleanScale,
    maxRounds: r.maxRounds ?? DEFAULT_RULES.maxRounds,
    backRowTaken: r.backRowTaken ?? DEFAULT_RULES.backRowTaken,
    maxAllies: r.maxAllies ?? DEFAULT_RULES.maxAllies,
    timing: {
      attack: { ...DEFAULT_RULES.timing.attack, ...r.timing?.attack },
      defend: { ...DEFAULT_RULES.timing.defend, ...r.timing?.defend },
    },
  };
}

function slot(s: z.infer<typeof SlotSchema>): SlotDef {
  return typeof s === 'string' ? { unit: s, row: 'front', lane: 0 } : { unit: s.unit, row: s.row ?? 'front', lane: s.lane ?? 0 };
}

interface Located<T> {
  file: string;
  path: string;
  value: T;
}

/**
 * Build content from already-read documents (in load order). `hooks` is the game's registry;
 * omitted, the content may use no hook.
 */
export function buildContent(docs: readonly ContentDoc[], hooks: HookRegistry = createHookRegistry()): Result<Content> {
  const issues: EngineIssue[] = [];
  const units = new Map<string, Located<UnitDef>>();
  const skills = new Map<string, Located<SkillFile>>();
  const statuses = new Map<string, Located<StatusFile>>();
  const named = new Map<string, Located<PrimitiveEffect>>();
  const battles = new Map<string, Located<BattleFile>>();

  function put<T extends { id: string }>(
    map: Map<string, Located<T>>,
    file: string,
    table: string,
    list: readonly T[] | undefined,
    what: string,
  ): void {
    (list ?? []).forEach((value, i) => {
      const path = joinPath(table, i, 'id');
      const prior = map.get(value.id);
      if (prior !== undefined) {
        issues.push(issue(path, `duplicate ${what} id ${JSON.stringify(value.id)} (first in ${prior.file})`, 'duplicate', file));
        return;
      }
      map.set(value.id, { file, path: joinPath(table, i), value });
    });
  }

  for (const doc of docs) {
    const parsed = ContentFileSchema.safeParse(doc.data);
    if (!parsed.success) {
      issues.push(...zodIssues(doc.file, parsed.error));
      continue;
    }
    const f = parsed.data;
    put(units, doc.file, 'units', f.units, 'unit');
    put(skills, doc.file, 'skills', f.skills, 'skill');
    put(statuses, doc.file, 'statuses', f.statuses, 'status');
    put(battles, doc.file, 'battles', f.battles, 'battle');
    (f.effects ?? []).forEach((e, i) => {
      const prior = named.get(e.id);
      if (prior !== undefined) {
        issues.push(issue(joinPath('effects', i, 'id'), `duplicate effect id ${JSON.stringify(e.id)} (first in ${prior.file})`, 'duplicate', doc.file));
        return;
      }
      named.set(e.id, { file: doc.file, path: joinPath('effects', i, 'effect'), value: e.effect });
    });
  }
  if (issues.length > 0) return fail(issues);

  /** Check one effect's references; return it with a `ref` resolved, or undefined when broken. */
  function check(e: Effect, file: string, path: string): PrimitiveEffect | undefined {
    if (e.kind === 'ref') {
      const target = named.get(e.id);
      if (target === undefined) {
        issues.push(issue(joinPath(path, 'id'), `unknown effect ${JSON.stringify(e.id)}`, 'unknown-ref', file));
        return undefined;
      }
      return target.value;
    }
    switch (e.kind) {
      case 'status':
        if (!statuses.has(e.id)) issues.push(issue(joinPath(path, 'id'), `unknown status ${JSON.stringify(e.id)}`, 'unknown-ref', file));
        break;
      case 'spawn':
        if (!units.has(e.unit)) issues.push(issue(joinPath(path, 'unit'), `unknown unit ${JSON.stringify(e.unit)}`, 'unknown-ref', file));
        break;
      case 'move':
        if (e.row === undefined && e.lane === undefined) issues.push(issue(path, 'a move effect needs row or lane', 'invalid', file));
        break;
      case 'hook': {
        const entry = hooks.get(e.id);
        if (entry === undefined) {
          issues.push(issue(joinPath(path, 'id'), `unknown hook ${JSON.stringify(e.id)} (registered: ${hooks.ids().join(', ') || 'none'})`, 'unknown-ref', file));
        } else if (entry.args !== undefined) {
          const r = entry.args.safeParse(e.args ?? {});
          if (!r.success) issues.push(...zodIssues(file, r.error, [path, 'args']));
        }
        break;
      }
      default:
        break;
    }
    return e;
  }

  // Named effects first, so their own hook/status references are checked where they are written.
  for (const [, n] of named) check(n.value, n.file, n.path);

  const out: Content = { units: {}, skills: {}, statuses: {}, battles: {}, hooks };
  for (const [id, s] of skills) {
    const effects: PrimitiveEffect[] = [];
    s.value.effects.forEach((e, i) => {
      const r = check(e, s.file, joinPath(s.path, 'effects', i));
      if (r !== undefined) effects.push(r);
    });
    out.skills[id] = { ...s.value, effects };
  }
  for (const [id, st] of statuses) {
    const { onTurnStart, ...rest } = st.value;
    const def: StatusDef = rest;
    if (onTurnStart !== undefined) {
      const effects: PrimitiveEffect[] = [];
      onTurnStart.forEach((e, i) => {
        const r = check(e, st.file, joinPath(st.path, 'onTurnStart', i));
        if (r !== undefined) effects.push(r);
      });
      def.onTurnStart = effects;
    }
    out.statuses[id] = def;
  }
  for (const [id, u] of units) {
    u.value.skills.forEach((sk, i) => {
      if (!skills.has(sk)) issues.push(issue(joinPath(u.path, 'skills', i), `unknown skill ${JSON.stringify(sk)}`, 'unknown-ref', u.file));
    });
    out.units[id] = u.value;
  }
  for (const [id, b] of battles) {
    const sides = { allies: b.value.allies.map(slot), foes: b.value.foes.map(slot) };
    for (const side of ['allies', 'foes'] as const) {
      sides[side].forEach((s, i) => {
        if (!units.has(s.unit)) {
          const raw = b.value[side][i];
          issues.push(issue(joinPath(b.path, side, i, ...(typeof raw === 'string' ? [] : ['unit'])), `unknown unit ${JSON.stringify(s.unit)}`, 'unknown-ref', b.file));
        }
      });
    }
    const rules = resolveRules(b.value.rules);
    if (sides.allies.length > rules.maxAllies) {
      issues.push(issue(joinPath(b.path, 'allies'), `a battle has at most ${rules.maxAllies} allies (rules.maxAllies)`, 'invalid', b.file));
    }
    out.battles[id] = { id, arena: b.value.arena, allies: sides.allies, foes: sides.foes, rules };
  }
  return issues.length > 0 ? fail(issues) : ok(out);
}

/**
 * Load content from a `pof.engine-game/1` manifest and the files it lists. `files` maps each
 * listed path to its parsed JSON. A listed file that is missing is an issue.
 */
export function loadContent(
  manifest: unknown,
  files: Readonly<Record<string, unknown>>,
  hooks?: HookRegistry,
): Result<Content> {
  const m = parseEngineGame(manifest);
  if (!m.ok) return fail(m.issues.map((i) => issue(i.path, i.message, 'invalid', 'manifest')));
  const docs: ContentDoc[] = [];
  const missing: EngineIssue[] = [];
  m.value.data.forEach((path, i) => {
    if (!Object.prototype.hasOwnProperty.call(files, path)) {
      missing.push(issue(joinPath('data', i), `content file ${JSON.stringify(path)} was not provided`, 'missing-file', 'manifest'));
    } else docs.push({ file: path, data: files[path] });
  });
  if (missing.length > 0) return fail(missing);
  if (m.value.hooks !== undefined && hooks === undefined) {
    return fail([issue('hooks', `the manifest names a hooks module (${m.value.hooks}) but no hook registry was given`, 'invalid', 'manifest')]);
  }
  return buildContent(docs, hooks);
}
