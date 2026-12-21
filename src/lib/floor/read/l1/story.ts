/**
 * L1 collections from sources beyond the snapshot, ported from `derivations/l1/stage-l1.mjs` (`rtaiQuest`,
 * `dialogueRtai`, `enemiesCollection`, `abilitiesCollection`) and the story builder (`app/story.js`, economy items),
 * generic over data shapes:
 *
 *  - Quests (the quest ledger): one row per quest (acceptance rolled up from its steps) and one per quest beat, with
 *    the Dialogue and voice column merged in (owner, 2026-12-21). A quest beat names the act beat that is the same
 *    moment (`actBeat`) and takes its state.
 *  - Enemies and Abilities (the combat lab tables).
 *  - Economy items: each decision card is an item, and each economy row (the simulator's flows) is one; items read out
 *    of the decisions' sentences by an agent are not derived here (they would arrive as agent data).
 */
import type { FloorL1, L1Coverage, Row } from '@/lib/floor/types';
import { compact, roll, rowId, trunc } from '../derive';
import type { FloorGame } from '../game';
import { actBeats, questDocs, twinsOf } from '../l2/quest';
import { questProduction } from '../l2/questProduction';
import { countVoices, questVoices, voiceProgress, type VoiceState } from '../l2/questVoice';
import type { Twin } from '@/lib/floor/model/l2/beat';
import { combatTables, questLedger, type LedgerQuest } from '../sources';
import { F } from './snapshot';

type L1 = FloorL1;

const COV: Readonly<Record<string, L1Coverage>> = { done: 'done', partial: 'partial', missing: 'missing', todo: 'missing', 'n/a': 'n/a' };
const cov = (state: string | undefined): L1Coverage => COV[state ?? ''] ?? 'unknown';

/** Quest rows (quests + quest beats), shared by Quests and the Story acts room. A quest's steps, a line's voice and a
 *  beat's state come from the functions its page uses (`l2/questProduction`, `l2/questVoice`, `l2/quest`). */
export function questRows(game: FloorGame): Row[] {
  const ledger = questLedger(game);
  if (!ledger) return [];
  const voices = questVoices(game);
  const docs = questDocs(game);
  const acts = actBeats(game);
  const written = docs.some((d) => d.lines.length);
  return ledger.quests.flatMap((q) => {
    const doc = docs.find((d) => d.id === q.questId);
    const beatOf = new Map((doc?.beats ?? []).flatMap((b) => b.lineIds.map((id) => [id, b.id])));
    const said = (doc?.lines ?? []).map((l) => ({ beat: beatOf.get(l.id), state: voices.line(q.questId, l.id).state }));
    return rowsOfQuest(q, said, written, (beat) => twinsOf(docs, acts, q.questId, beat)[0]);
  });
}

function rowsOfQuest(q: LedgerQuest, said: readonly { beat: string | undefined; state: VoiceState }[], hasLines: boolean, twin: (beat: string) => Twin | undefined): Row[] {
  const plan = q.snapshot.plan;
  const count = countVoices(said);
  const voice = voiceProgress(count);
  const steps = questProduction(q, count).map((s) => compact({ key: s.key, label: s.label, status: s.state, detail: trunc(s.detail, 600) }));
  const quest = compact({
    id: rowId.quest(q.questId), kind: 'quest', name: q.title, subtitle: trunc(plan.logline, 4000), act: q.act || undefined, state: q.status || undefined,
    beats: plan.beats.length || undefined, steps,
    ...(count.lines ? { lines: count.lines, linesRecorded: count.lines - count.none - count.temporary, linesTemporary: count.temporary } : {}),
    coverage: { quest: roll(steps.map((s) => s.status)), ...(hasLines ? { voice: cov(voice.state) } : {}) },
    ...(hasLines ? { detail: { voice: voice.text } } : {}),
  }) as Row;
  const beats = plan.beats.map((b, i) => {
    const t = twin(b.id);
    const v = voiceProgress(countVoices(said.filter((l) => l.beat === b.id)));
    return compact({
      id: rowId.questBeat(q.questId, b.id), kind: 'quest-beat', quest: q.questId, name: b.title, subtitle: trunc(b.summary, 4000),
      act: q.act || undefined, order: i + 1, actBeat: t?.key, coverage: { quest: cov(t?.state), ...(hasLines ? { voice: cov(v.state) } : {}) },
      detail: { quest: t ? `As marked in the act plan, under "${t.title}".` : 'No beat of the act plan names it, so nothing says how far it is.', ...(hasLines ? { voice: v.text } : {}) },
    }) as Row;
  });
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
      F('quest', 'Quest acceptance', 'real: the quest\'s production steps (the ledger\'s checks and its voices); a quest beat takes the state of the act beat that names it, unknown when none does', { measured: true }),
      ...(hasLines ? [F('voice', 'Dialogue and voice', 'real: the quest\'s written lines with their voices (all final -> done, some recorded or temporary -> partial, none -> missing; no lines -> n/a)', { measured: true })] : []),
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
