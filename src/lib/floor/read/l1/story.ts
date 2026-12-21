/**
 * L1 collections from sources beyond the snapshot, ported from `derivations/l1/stage-l1.mjs` (`rtaiQuest`,
 * `dialogueRtai`, `enemiesCollection`, `abilitiesCollection`) and the story builder (`app/story.js`, economy items),
 * generic over data shapes:
 *
 *  - Quests (the quest ledger): one row per quest (acceptance rolled up from its steps) and one per quest beat, with
 *    the Dialogue and voice column merged in (owner, 2026-12-21): a quest's lines written / recorded from
 *    `voice_lines` + `voice_takes`. Beats carry no per-beat state (unknown).
 *  - Enemies and Abilities (the combat lab tables).
 *  - Economy items: each decision card is an item, and each economy row (the simulator's flows) is one; items read out
 *    of the decisions' sentences by an agent are not derived here (they would arrive as agent data).
 */
import type { FloorL1, L1Coverage, Row } from '@/lib/floor/types';
import { compact, roll, rowId, trunc } from '../derive';
import type { FloorGame } from '../game';
import { combatTables, questLedger, voiceLines, voiceTakes, type LedgerQuest } from '../sources';
import { F } from './snapshot';

type L1 = FloorL1;

const stepCoverage = (status: string | undefined): L1Coverage =>
  status === 'pass' ? 'done' : status === 'deferred' || status === 'pending' || status === 'fail' ? 'partial' : 'missing';

/** Lines per quest: { written, recorded, total }. */
function lineStats(game: FloorGame): Map<string, { total: number; written: number; recorded: number; approved: number }> {
  const takes = voiceTakes(game);
  const out = new Map<string, { total: number; written: number; recorded: number; approved: number }>();
  for (const l of voiceLines(game)) {
    const s = out.get(l.questId) ?? { total: 0, written: 0, recorded: 0, approved: 0 };
    s.total++;
    if (l.text) s.written++;
    const t = takes.get(l.lineId);
    if (t?.n) s.recorded++;
    if (t?.ok) s.approved++;
    out.set(l.questId, s);
  }
  return out;
}

const voiceCov = (s: { total: number; recorded: number; approved: number } | undefined): L1Coverage =>
  !s || !s.total ? 'n/a' : s.approved === s.total ? 'done' : s.recorded > 0 ? 'partial' : 'missing';

/** Quest rows (quests + quest beats), shared by Quests and the Story acts room. */
export function questRows(game: FloorGame): Row[] {
  const ledger = questLedger(game);
  if (!ledger) return [];
  const lines = lineStats(game);
  const hasLines = lines.size > 0;
  const out: Row[] = [];
  for (const q of ledger.quests) out.push(...rowsOfQuest(q, hasLines ? lines.get(q.questId) : undefined, hasLines));
  return out;
}

function rowsOfQuest(q: LedgerQuest, ls: { total: number; written: number; recorded: number; approved: number } | undefined, hasLines: boolean): Row[] {
  const plan = q.snapshot.plan;
  const steps = q.steps.map((s) => compact({ key: s.key, label: s.label, tier: s.acceptance.tier, status: s.acceptance.status, detail: trunc(s.acceptance.detail || s.acceptance.reason, 160) }));
  const quest = compact({
    id: rowId.quest(q.questId), kind: 'quest', name: q.title, subtitle: trunc(plan.logline, 4000), act: q.act || undefined, state: q.status || undefined,
    beats: plan.beats.length || undefined, steps,
    ...(ls ? { lines: ls.total, linesRecorded: ls.recorded } : {}),
    coverage: { quest: roll(q.steps.map((s) => stepCoverage(s.acceptance.status))), ...(hasLines ? { voice: voiceCov(ls) } : {}) },
  }) as Row;
  const beats = plan.beats.map((b, i) => compact({
    id: rowId.questBeat(q.questId, b.id), kind: 'quest-beat', quest: q.questId, name: b.title, subtitle: trunc(b.summary, 4000),
    act: q.act || undefined, order: i + 1, coverage: { quest: 'unknown', ...(hasLines ? { voice: 'unknown' } : {}) },
  }) as Row);
  return [quest, ...beats];
}

export function questsCollection(game: FloorGame, title: string): L1 | null {
  const ledger = questLedger(game);
  if (!ledger) return null;
  const rows = questRows(game);
  const hasLines = rows.some((r) => r.coverage.voice !== undefined);
  return {
    gameId: game.id, node: 'quests', title, real: true, kindHint: 'story',
    source: `the quest ledger (GET /api/games/${ledger.gameId}/quests: games/<id>/quests/<quest>/quest.json + step acceptance)${hasLines ? ' + voice_lines / voice_takes' : ''}`,
    rows,
    facets: [
      F('quest', 'Quest acceptance', 'real: quest steps[].acceptance status (pass -> done, deferred/pending/fail -> partial); quest beats carry no per-beat state -> unknown', { measured: true }),
      ...(hasLines ? [F('voice', 'Dialogue and voice', 'real: voice_lines for the quest with voice_takes (all approved -> done, some recorded -> partial, none recorded -> missing; no lines -> n/a); Dialogue merged into Quests (owner, 2026-12-21)', { measured: true })] : []),
    ],
    groups: { by: 'act', counts: rows.filter((r) => r.kind === 'quest').reduce<Record<string, number>>((m, r) => ({ ...m, [String(r.act ?? '(none)')]: (m[String(r.act ?? '(none)')] ?? 0) + 1 }), {}) },
  };
}

const title = (id: string) => id.replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
const val = (v: unknown) => (typeof v === 'string' ? trunc(v, 600) : typeof v === 'number' || typeof v === 'boolean' ? v : undefined);

export function enemiesCollection(game: FloorGame): L1 | null {
  const combat = combatTables(game);
  const rows = combat?.tables.enemies ?? [];
  if (!combat || !rows.length) return null;
  return {
    gameId: game.id, node: 'enemies', title: 'Enemies', real: true, kindHint: 'library',
    source: `combat lab (GET /api/games/${combat.gameId}/combat-lab) tables.enemies`,
    rows: rows.map((r, i) => {
      const v = r.values;
      const id = String(v.id ?? `enemy-${i + 1}`);
      return compact({ id, name: title(id), subtitle: trunc(v.doc, 160), body: val(v.body), tier: val(v.tier), hp: val(v.hp), weapon: val(v.weapon), signature: val(v['signature.kind']), coverage: { data: 'done', art: 'unknown', animations: 'unknown', audio: 'unknown', moveset: 'unknown', ai: 'unknown' } }) as Row;
    }),
    facets: [
      F('data', 'Tuned data row', 'real: a row in the combat lab enemies table', { measured: true }),
      ...(['art', 'animations', 'audio', 'moveset', 'ai'] as const).map((k) => F(k, { art: 'Art', animations: 'Animations', audio: 'Audio', moveset: 'Moveset', ai: 'AI designed' }[k], 'unknown: Poof serves no per-enemy production stages (the game repo\'s enemy register is not read by Poof)', { measured: false })),
    ],
  };
}

export function abilitiesCollection(game: FloorGame): L1 | null {
  const combat = combatTables(game);
  const pw = combat?.tables.powers ?? [];
  const ml = combat?.tables.melee ?? [];
  if (!combat || pw.length + ml.length === 0) return null;
  return {
    gameId: game.id, node: 'abilities', title: 'Abilities', real: true, kindHint: 'library',
    source: `combat lab (GET /api/games/${combat.gameId}/combat-lab) tables.powers + tables.melee`,
    facets: [
      F('data', 'Tuned data row', 'real: a row in the combat lab powers or melee table', { measured: true }),
      F('barks', 'Barks bound', 'derived: a powers row names bark_on and bark_off cue ids; melee rows carry none -> n/a', { measured: true }),
      F('animations', 'Animation', 'unknown: no per-ability animation record is served', { measured: false }),
      F('vfx', 'VFX', 'unknown: nothing measures it per ability', { measured: false }),
    ],
    rows: [
      ...pw.map((r) => {
        const v = r.values;
        return compact({
          id: `power:${String(v.id)}`, name: title(String(v.id)), subtitle: trunc(`ghost power \u00B7 ${v.duration_s}s, cooldown ${v.cooldown_s}s, madness ${v.madness_cost}`, 600),
          kind: 'power', cooldown: val(v.cooldown_s), duration: val(v.duration_s), madnessCost: val(v.madness_cost), interruptOn: val(v.interrupt_on),
          coverage: { data: 'done', barks: v.bark_on && v.bark_off ? 'done' : 'missing', animations: 'unknown', vfx: 'unknown' },
        }) as Row;
      }),
      ...ml.map((r) => {
        const v = r.values;
        return compact({
          id: `melee:${String(v.id)}`, name: String(v.id).replace(/_/g, ' '), subtitle: trunc(v.doc ?? `${v.group} \u00B7 damage ${v.damage}`, 140),
          kind: 'melee', group: val(v.group), damage: val(v.damage), reach: val(v.reach_m),
          coverage: { data: 'done', barks: 'n/a', animations: 'unknown', vfx: 'unknown' },
        }) as Row;
      }),
    ],
  };
}

/** One economy item per decision card and per economy row (`app/story.js` `economy()`). */
export function economyItems(c: L1): NonNullable<L1['economy']> {
  const KIND: Record<string, 'source' | 'sink' | 'converter'> = { faucet: 'source', sink: 'sink', converter: 'converter' };
  const cards = (c.cards ?? []).map((r, i) => compact({
    key: `decision:${r.key ?? i}`, rowId: `c${i}`, kind: 'decision' as const, name: r.title, state: r.state,
    value: r.body, question: r.question, decision: r.key, source: r.source,
  }));
  const rows = c.rows.map((r) => {
    const flow = typeof r.type === 'string' ? KIND[r.type] : undefined;
    const value = typeof r.value === 'string' ? r.value : r.baseAmount !== undefined ? `${String(r.baseAmount)} base \u00B7 ${String(r.perHour)}/h` : undefined;
    return compact({
      key: r.id, rowId: r.id, kind: (typeof r.ecoKind === 'string' && ['currency', 'source', 'sink', 'converter', 'flow'].includes(r.ecoKind) ? r.ecoKind : flow ?? 'flow') as 'flow',
      name: r.name, state: r.state ?? 'unknown', value, decision: typeof r.decision === 'string' ? r.decision : undefined,
      source: typeof r.source === 'string' ? r.source : c.source,
    });
  });
  return [...cards, ...rows];
}
