/**
 * The Hall's decisions (port of `derivations/hall/stage-hall.mjs`, decisions section): one entry per decision of
 * `DEFAULT_DIMENSIONS` for a game with a status snapshot, with its effective state, the agent's draft (never shown as
 * an answer), the recorded answer and who gave it, the full history from `gs_history`, what it waits on and what it
 * unblocks, and its options (the newest Studio round's variants, else the choices of an open conflict problem).
 *
 * A game with no status snapshot has no decision source: `game.decisions = { state: 'no-source' }`, never a 0.
 * Links to L0 areas (`links.l0`) are the staging rule `SUBJECT_AREAS` filtered to the areas the game's plan has; when
 * the caller does not know the plan's areas, the links are omitted rather than guessed.
 */
import { DECISION_STATE_LABELS, DEFAULT_DIMENSIONS, ProblemActionSchema, type DecisionState } from '@pof-std/contracts';
import { isSettled } from '@/lib/floor/states';
import { wireDimension } from '@/lib/game-status/snapshot';
import type { DecisionRow, HistoryRow, ProblemRow } from '@/lib/game-status/statusDb';
import { jsonOf, parseWith } from '@/lib/floor/door';
import { compact, trunc } from '@/lib/floor/read/derive';
import { hasTable, type FloorGame } from '@/lib/floor/read/game';
import type { HallDecision } from '@/lib/floor/types';

/** Decision subject -> the L0 area ids it governs (the prototype's staging mapping; filtered per game). */
const SUBJECT_AREAS: Readonly<Record<string, readonly string[]>> = {
  'vision.*': ['vision'],
  'play.genre': ['vision', 'battle'], 'play.loop': ['battle', 'quests', 'acts'], 'play.verbs': ['abilities', 'controls', 'battle'],
  'play.camera': ['controls', 'battle'], 'play.input': ['controls', 'battle', 'hud'], 'play.session': ['acts', 'saving'],
  'play.difficulty': ['ai-difficulty'], 'play.progression': ['economy', 'abilities', 'equipment'], 'play.playtest': ['tech'],
  'story.setting': ['districts', 'arena', 'codex'], 'story.structure': ['acts', 'quests'], 'story.cast': ['characters'],
  'story.world': ['districts', 'arena', 'boss-arenas'], 'story.quests': ['quests', 'acts'],
  'story.dialogue': ['dialogue', 'voice-lines', 'voice'], 'story.canon': ['codex', 'characters'],
  'systems.combat': ['battle', 'weapons', 'abilities', 'enemies'], 'systems.economy': ['economy', 'equipment', 'affixes'],
  'systems.ai': ['ai-difficulty', 'enemies'], 'systems.save': ['saving'], 'systems.procgen': ['districts', 'affixes'],
  'systems.multiplayer': [], 'systems.physics': ['vehicles'], 'systems.accessibility': ['controls', 'hud'],
  'look.art': ['characters', 'arena', 'districts', 'props'], 'look.theme': [], 'look.sources': ['characters', 'props', 'music'],
  'look.animation': ['characters', 'enemies'], 'look.ui': ['hud'], 'look.music': ['music'], 'look.sfx': ['sfx', 'ambience'],
  'tech.*': ['tech'], 'tech.playtimeAi': ['llm-cost', 'tech'],
  'ship.storePage': ['store'], 'ship.agents': ['llm-cost'], 'ship.budget': ['llm-cost'], 'ship.*': [], 'rights.*': [],
};

/** The plan's area ids a decision governs, or undefined when the plan's areas are not known. */
export function areasFor(dimension: string, areaIds: ReadonlySet<string> | undefined): string[] | undefined {
  if (!areaIds) return undefined;
  const [area] = dimension.split('.');
  const want = SUBJECT_AREAS[dimension] ?? SUBJECT_AREAS[`${area}.*`] ?? [];
  return want.filter((id) => areaIds.has(id));
}

const WHO_MEANING: Readonly<Record<string, string>> = {
  ask: 'the owner answers it', propose: 'the agent drafts, the owner confirms', derive: 'the agent works it out, the owner confirms',
};
const STATE_LABEL = new Map<string, string>(DECISION_STATE_LABELS.map((s) => [s.id, s.label]));

export const hallAreas = () => DEFAULT_DIMENSIONS.areas.map((a) => ({ id: a.id, label: a.label, purpose: a.purpose }));
export const hallDecisionStates = () => DECISION_STATE_LABELS.map((s) => ({ id: s.id, label: s.label, meaning: s.meaning }));

/** A decision's id in the Hall: `<gameId>:<dimension>`. */
export const decisionId = (gameId: string, dimension: string) => `${gameId}:${dimension}`;

export interface DecisionInputs {
  /** The plan's area ids (for `links.l0`); absent = links omitted. */
  areaIds?: ReadonlySet<string>;
  /** Explorations per dimension (ids, oldest first) and the newest round's options per dimension. */
  explorationsByDim: ReadonlyMap<string, string[]>;
  studioQuestionByDim: ReadonlyMap<string, string>;
  optionsByDim: ReadonlyMap<string, HallDecision['options']>;
}

function problemAction(json: string | null) {
  const raw = jsonOf(json);
  if (!raw.ok) return undefined;
  const r = parseWith(ProblemActionSchema, raw.data);
  return r.ok ? r.data : undefined;
}

export function buildDecisions(game: FloorGame, inputs: DecisionInputs): { decisions: HallDecision[]; used: Set<string> } {
  const used = new Set<string>();
  const snap = game.snapshot;
  if (!snap) return { decisions: [], used };
  used.add('api:status').add('contract:dimensions');
  const { db } = game;
  const rows = new Map<string, DecisionRow>();
  if (hasTable(db, 'gs_decisions')) {
    for (const r of db.prepare('SELECT * FROM gs_decisions WHERE game_id = ?').all(game.id) as DecisionRow[]) rows.set(wireDimension(r.dimension), r);
  }
  const history = new Map<string, HistoryRow[]>();
  if (hasTable(db, 'gs_history')) {
    for (const h of db.prepare('SELECT * FROM gs_history WHERE game_id = ? AND dimension IS NOT NULL ORDER BY id').all(game.id) as HistoryRow[]) {
      const k = wireDimension(h.dimension as string);
      history.set(k, [...(history.get(k) ?? []), h]);
    }
  }
  const conflicts = new Map<string, ProblemRow>();
  if (hasTable(db, 'gs_problems')) {
    for (const p of db.prepare("SELECT * FROM gs_problems WHERE game_id = ? AND status = 'open' ORDER BY opened_at").all(game.id) as ProblemRow[]) {
      const a = problemAction(p.action_json);
      if (a?.needsHuman && a.choices.length && !conflicts.has(p.dimension)) conflicts.set(wireDimension(p.dimension), p);
    }
  }
  const unblocks = new Map<string, string[]>();
  for (const d of DEFAULT_DIMENSIONS.dimensions) for (const dep of d.dependsOn) unblocks.set(dep, [...(unblocks.get(dep) ?? []), d.id]);
  const stateOf = (id: string): string => snap.dimensions[id]?.state ?? rows.get(id)?.state ?? 'open';

  const decisions = DEFAULT_DIMENSIONS.dimensions.map((dim): HallDecision => {
    const v = snap.dimensions[dim.id];
    const row = rows.get(dim.id);
    const state = (v?.state ?? row?.state ?? 'open') as DecisionState;
    const area = DEFAULT_DIMENSIONS.areas.find((a) => a.id === dim.area);
    const hist = history.get(dim.id) ?? [];
    let options = inputs.optionsByDim.get(dim.id) ?? [];
    let optionsFrom: string | undefined = options.length ? 'the newest Studio round' : undefined;
    const conflict = conflicts.get(dim.id);
    if (!options.length && conflict) {
      const a = problemAction(conflict.action_json);
      options = (a?.choices ?? []).map((c, i) => compact({ label: String.fromCharCode(65 + i), summary: c.label, then: c.then }));
      optionsFrom = `problem ${conflict.id} choices`;
      used.add('db:gs_problems');
    }
    if (row) used.add('db:gs_decisions');
    if (hist.length) used.add('db:gs_history');
    const l0 = areasFor(dim.id, inputs.areaIds);
    const src = [v ? 'api:status' : undefined, row ? 'db:gs_decisions' : undefined, 'contract:dimensions', hist.length ? 'db:gs_history' : undefined, conflict && optionsFrom?.startsWith('problem') ? 'db:gs_problems' : undefined, (inputs.explorationsByDim.get(dim.id)?.length ?? 0) > 0 ? 'db:studio' : undefined, l0 ? 'derived:links' : undefined]
      .filter((s): s is string => s !== undefined);
    if (l0) used.add('derived:links');
    return compact({
      id: decisionId(game.id, dim.id),
      dimension: dim.id,
      area: dim.area,
      areaLabel: area?.label ?? dim.area,
      label: dim.label,
      question: dim.question,
      studioQuestion: trunc(inputs.studioQuestionByDim.get(dim.id), 4000),
      who: dim.who,
      whoMeaning: WHO_MEANING[dim.who],
      state,
      stateLabel: STATE_LABEL.get(state) ?? state,
      settled: isSettled(state),
      stateBasis: v ? 'status snapshot' : row ? 'gs_decisions row' : 'no stored row: open (unknown is not missing)',
      proposal: trunc(v?.proposal ?? row?.proposal, 4000),
      answer: trunc(v?.answer ?? row?.answer, 4000),
      answeredBy: trunc(row?.decided_by ?? v?.provenance?.decidedBy, 600),
      answeredAt: row?.decided_at ?? v?.provenance?.decidedAt ?? undefined,
      reason: trunc(v?.reason ?? row?.reason, 4000),
      unproven: v?.unproven?.map((w) => trunc(w, 4000) ?? w),
      source: trunc(v?.provenance?.source ?? row?.source, 4000),
      updatedAt: row?.updated_at,
      options,
      optionsFrom,
      dependsOn: [...dim.dependsOn],
      blockedBy: dim.dependsOn.filter((dep) => !isSettled(stateOf(dep) as DecisionState)),
      unblocks: unblocks.get(dim.id) ?? [],
      explorationIds: inputs.explorationsByDim.get(dim.id) ?? [],
      history: hist.map((h) => compact({ at: h.at, who: h.who, kind: h.kind, from: trunc(h.from_val, 4000), to: trunc(h.to_val, 4000), what: trunc(h.what, 4000) })),
      links: compact({ area: dim.area, l0 }),
      src,
    }) as HallDecision;
  });
  // compact() drops empty arrays; the schema requires these keys, so put them back.
  for (const d of decisions) {
    d.options ??= []; d.dependsOn ??= []; d.blockedBy ??= []; d.unblocks ??= []; d.explorationIds ??= []; d.history ??= [];
  }
  return { decisions, used };
}
