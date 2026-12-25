/**
 * The checks of a quest's five steps (spark `gta-quest-loop`, WP2). Pure over one step's part of the quest's
 * `ContractSnapshot` — the server derives it from `games/gtai/quests/<id>/` (`questRead.ts`), so every
 * verdict here is a reading of files on disk, never a toggle.
 *
 * Shared rules:
 *  - "not yet" (unmeasured guard, no judge report, missing art) is `pending` with the reason, never pass;
 *  - a defect the folder proves (no source path, unparseable package, blocked guard, failed selftest) is `fail`;
 *  - no evidence from the engine yet is `deferred`, never pass.
 */
import { unboundReason } from '@/lib/games/registry';
import type {
  ContractSnapshot, ContractStepKey, CouncilFacts, GuardsFacts, InGameFacts, PackageFacts, PlanFacts,
} from '@/lib/games/quests/questSnapshot';

/** What a check answers. `tier` says how strong the proof is: L0 the file's data, L2 files on disk, L3 a run of the game. */
export interface QuestCheck {
  label: string;
  tier: 'L0' | 'L2' | 'L3';
  status: 'pass' | 'pending' | 'fail' | 'deferred';
  detail: string;
  /** Why it did not pass. */
  reason?: string;
}

type Res = Omit<QuestCheck, 'label' | 'tier'>;
const ok = (detail: string): Res => ({ status: 'pass', detail });
const notYet = (detail: string, reason: string): Res => ({ status: 'pending', detail, reason });
const bad = (detail: string, reason: string): Res => ({ status: 'fail', detail, reason });
const list = (xs: readonly string[]) => xs.join(', ');

function councilFacts(c: CouncilFacts): Res {
  if (!c.sources.length) return bad('no source path', 'provenance.sources names no council path — the package cannot say which proposals it fused');
  if (!c.runId) {
    return c.candidates.length > 1
      ? notYet('council run ambiguous', `${c.candidates.length} council runs hold every source path (${list(c.candidates)}); record provenance.runId in quest.json`)
      : bad('no council run', `no run under games/gtai/quests/_council/ holds the source paths ${list(c.sources)}`);
  }
  if (!c.runDirExists) return bad('council run folder missing', `${c.runDir} does not exist (run id ${c.runIdBasis})`);
  const seats = c.seatsError
    ? `seats.json unreadable: ${c.seatsError}`
    : c.seats.length ? c.seats.map((s) => `${s.seat} ${s.state}`).join(', ') : 'seats.json unrecorded';
  return ok(`run ${c.runId} (${c.runIdBasis}) · ${seats} · ${c.paths.length} paths · fused from ${list(c.sources)}`);
}

function planFacts(p: PlanFacts): Res {
  if (!p.parsed) return bad('package does not parse', `not gtai.quest/1 — ${p.error ?? 'unknown parse error'}`);
  const empty = [!p.whyNotFiller.trim() && 'whyNotFiller', !p.ownerNotes.trim() && 'provenance.ownerNotes'].filter(Boolean) as string[];
  if (empty.length) return bad(`${empty.length} required field(s) empty`, `empty: ${list(empty)} — no quest is filler, and the owner's fusion notes are kept verbatim`);
  return ok(`"${p.title}" · ${p.act} · ${p.beats.length} beats · ${p.autosavePoints.length} autosave point(s) · ${p.characters.length} characters`);
}

function guardsFacts(g: GuardsFacts): Res {
  if (g.error) return notYet('guards not measured', g.error);
  if (!g.verdict) return notYet('guards not run', 'the package does not parse, so there is nothing to assess (see Plan)');
  const v = g.verdict;
  if (v.blocked) {
    const errors = v.guards.filter((x) => v.blockedBy.includes(x.guard))
      .flatMap((x) => x.findings.filter((f) => f.severity === 'error').map((f) => `${x.guard}:${f.code}`));
    return bad(`blocked by ${list(v.blockedBy)}`, `red guard(s) without an owner override: ${list(v.blockedBy)} (${list(errors.slice(0, 6))})`);
  }
  const unmeasured = v.guards.filter((x) => x.state === 'unmeasured');
  if (unmeasured.length) {
    return notYet(`${unmeasured.length} guard(s) unmeasured`, `unmeasured is never green: ${unmeasured.map((x) => `${x.guard} (${x.basis})`).join('; ')}`);
  }
  if (!g.judge.present) return notYet('no line judge report', `${g.judge.path} is missing — run council.mjs judge`);
  if (g.judge.error) return bad('line judge report invalid', `${g.judge.path}: ${g.judge.error}`);
  // A guard that did not pass and was overridden is never counted among the passed ones.
  const overridden = v.guards.filter((x) => x.state === 'red')
    .map((x) => `${x.guard} overridden: ${g.overrides.find((o) => o.guard === x.guard)?.reason ?? '(reason missing)'}`);
  const count = overridden.length ? `${v.guards.length - overridden.length} of ${v.guards.length} guards passed` : `${v.guards.length} guards clear`;
  return ok(`${count} · judge ${g.judge.judgeSeat} on ${g.judge.authorSeat}'s lines${overridden.length ? ` · ${overridden.join(' · ')}` : ''}`);
}

function packageFacts(p: PackageFacts): Res {
  if (!p.parsed) return notYet('package does not parse', 'nothing to check until quest.json parses (see Plan)');
  if (p.lines.unreserved.length) {
    return bad(`${p.lines.unreserved.length} line(s) without audio`, `lines must reserve \`audio\` (null until the voice pass): ${list(p.lines.unreserved)}`);
  }
  const missing = p.newCharacters.filter((c) => c.art.length === 0);
  if (missing.length) {
    return notYet(`${missing.length}/${p.newCharacters.length} new character(s) without art`, `no art under art/<characterId>* for: ${list(missing.map((c) => c.id))}`);
  }
  return ok(`${p.newCharacters.length} new character(s) with art · ${p.lines.total} lines, audio reserved (${p.lines.recorded} recorded)`);
}

function inGameFacts(g: InGameFacts): Res {
  const adapter = unboundReason('gtai');
  if (!g.selftest.present) return { status: 'deferred', detail: 'no runtime evidence yet', reason: `${adapter}; no ${g.selftest.path} yet` };
  if (g.selftest.error) return bad('selftest unreadable', `${g.selftest.path}: ${g.selftest.error}`);
  if (g.selftest.state === 'failed' || g.selftest.state === 'error') return bad(`selftest ${g.selftest.state}`, `${g.selftest.path} records state "${g.selftest.state}"`);
  if (g.selftest.state !== 'succeeded') {
    return { status: 'deferred', detail: `selftest ${g.selftest.state}`, reason: `${adapter}; selftest state is "${g.selftest.state}", not "succeeded"` };
  }
  const frame = g.selftest.frame ? g.frames.find((f) => f === g.selftest.frame) : g.frames[0];
  if (!frame) {
    const want = g.selftest.frame ? `the named frame ${g.selftest.frame}` : 'a PNG frame';
    return { status: 'deferred', detail: 'selftest succeeded, no frame', reason: `${adapter}; ${want} is missing from the evidence folder` };
  }
  return ok(`file evidence: selftest succeeded + frame ${frame} (written by the Godot runtime; PoF did not observe the run — ${adapter})`);
}

export const QUEST_CHECKS: { readonly [K in ContractStepKey]: { label: string; tier: QuestCheck['tier']; grade: (facts: ContractSnapshot[K]) => Res } } = {
  council: { label: 'Council run on record', tier: 'L2', grade: councilFacts },
  plan: { label: 'Plan parses, not filler', tier: 'L0', grade: planFacts },
  guards: { label: 'Guards clear + judged', tier: 'L0', grade: guardsFacts },
  package: { label: 'Package assets present', tier: 'L2', grade: packageFacts },
  inGame: { label: 'In-game runtime evidence', tier: 'L3', grade: inGameFacts },
};

/** Check one step of a quest: the ledger and the mirror grade here. */
export function checkQuestStep<K extends ContractStepKey>(key: K, facts: ContractSnapshot[K]): QuestCheck {
  const { label, tier, grade } = QUEST_CHECKS[key];
  return { label, tier, ...grade(facts) };
}
