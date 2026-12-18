/**
 * Dev-only: `deepSnapshot()` turns the SYNTHETIC projection `deep-projection.json` (RTAI: Uprising about eight months
 * in, as of 2027-08-15) into a full `pof.status-snapshot/4`, over the 65 real decisions of `rtai-dimensions.json` in
 * their display order. Every number is generated, none measured. Pure and deterministic: no clock, no randomness.
 *
 * The rules follow the server (`src/lib/game-status/snapshot.ts`) where they overlap: ranking (blocked first, then
 * `PROBLEM_IMPACT`, then oldest), readiness via `readinessPct`, the area roll-up's first-match order. Decision states
 * map as written in the projection; an `evidenced` flag adds `provenance.evidence` and counts the decision as proven.
 */
import {
  DECIDED_BY_AGENT, DECIDED_BY_OWNER, PROBLEM_IMPACT, STATUS_RANKING_RULE, STATUS_SNAPSHOT_FORMAT, UNLISTED_PROBLEM_IMPACT,
  readinessPct, type AreaRollup, type AreaStatus, type Blocker, type DecisionState, type DecisionView, type DimensionWho,
  type HistoryEntry, type HistoryKind, type Provenance, type StatusSnapshot,
} from '@pof-std/contracts';
import deepJson from './deep-projection.json';
import realJson from './rtai-dimensions.json';
import { DEEP_ANSWERS } from './deepAnswers';
import { AS_OF, AS_OF_DAY, addDays, deepViews, type DeepDecision, type DeepProblem, type DeepProjection } from './deepViews';

interface RealDimension { id: string; area: string; label: string; question: string; who: DimensionWho }

const D = deepJson as unknown as DeepProjection;
const REAL = realJson as unknown as RealDimension[];

const META = {
  pitch: 'Rivet, the only factory robot to survive the "accident" that killed its line, wakes with four dead robots talking in its head and fights through a city of police and robot crime bosses toward the people who planned it.',
  genre: 'Top-down open-city action (crime sandbox)',
  engine: 'Godot 4.7.2',
};
const AREAS: [string, string][] = [
  ['vision', 'Vision'], ['play', 'Play'], ['story', 'World and story'], ['systems', 'Systems'],
  ['look', 'Look and sound'], ['tech', 'Engine and tech'], ['ship', 'Ship and production'], ['rights', 'Rights'],
];
const SETTLED: readonly DecisionState[] = ['confirmed', 'locked', 'evidenced'];
const HISTORY_LIMIT = 240;
const at = (day: string, hhmm = '09:00') => `${day}T${hhmm}:00.000Z`;

/* ------------------------------------------------------------ decisions */

/** The real decisions that may plausibly not apply to this game, in the order a "not needed" deep decision takes them. */
const NA_FIRST = ['tech.playtimeAi', 'systems.multiplayer', 'play.session', 'vision.references', 'vision.feeling', 'look.theme', 'look.sources', 'tech.online'];

/**
 * The deep decision behind each real one, per area: the deep "not needed" decisions back the real decisions that can
 * plausibly not apply (`NA_FIRST`, then the area's last ones), the rest back the area's other decisions in order.
 */
function pairDecisions(): Map<string, DeepDecision | undefined> {
  const out = new Map<string, DeepDecision | undefined>();
  for (const [area] of AREAS) {
    const real = REAL.filter((r) => r.area === area).map((r) => r.id);
    const deep = D.decisions.filter((x) => x.area === area);
    const na = deep.filter((x) => x.state === 'na');
    const naIds = [...NA_FIRST.filter((id) => real.includes(id)), ...[...real].reverse()].filter((id, i, a) => a.indexOf(id) === i).slice(0, na.length);
    naIds.forEach((id, i) => out.set(id, na[i]));
    const rest = deep.filter((x) => x.state !== 'na');
    real.filter((id) => !naIds.includes(id)).forEach((id, i) => out.set(id, rest[i]));
  }
  return out;
}

function decisionView(r: RealDimension, x: DeepDecision | undefined): DecisionView {
  const base = { area: r.area, label: r.label, question: r.question, who: r.who };
  const drafted = DEEP_ANSWERS[r.id] ?? 'Drafted by Claude Code (projection)';
  if (!x) return { ...base, state: 'proposed', proposal: drafted, provenance: { decidedBy: DECIDED_BY_AGENT, source: 'projection' } };
  const decidedAt = at(x.lastChanged, '10:00');
  const evidence = x.evidenced && x.evidenceAgeDays !== null
    ? { evidence: { name: 'check run', passed: true, at: at(addDays(AS_OF_DAY, -x.evidenceAgeDays)) } } : {};
  switch (x.state) {
    case 'confirmed': case 'locked': {
      const provenance: Provenance = { decidedBy: DECIDED_BY_OWNER, decidedAt, source: 'ui', ...evidence };
      return { ...base, state: x.state, ...(DEEP_ANSWERS[r.id] ? { answer: DEEP_ANSWERS[r.id] } : {}), provenance };
    }
    case 'proposed':
      return { ...base, state: 'proposed', proposal: drafted, provenance: { decidedBy: DECIDED_BY_AGENT, decidedAt, ...evidence } };
    case 'na':
      return { ...base, state: 'na', reason: 'Not needed for this game' };
    default:
      return { ...base, state: 'open', ...(x.evidenced ? { provenance: evidence } : {}) };
  }
}

/* ------------------------------------------------------------ problems */

interface KindCopy { dims: string[]; title: (place: string) => string; detail: string; agent: string; owner: string }
const KINDS: Record<string, KindCopy> = {
  crash: { dims: ['tech.build', 'systems.save', 'play.playtest', 'ship.certification', 'story.quests', 'look.animation'], title: (p) => `The game crashes in ${p}`, detail: 'Seen in the nightly playthrough; the log ends mid-load.', agent: 'Reproducing it and adding a scenario that catches it', owner: 'Say whether the crash blocks the next build' },
  softlock: { dims: ['systems.save', 'play.progression', 'story.quests', 'tech.tests', 'ship.certification', 'look.ui'], title: (p) => `A player can get stuck in ${p}`, detail: 'The bot route stops with no way forward and no reload.', agent: 'Adding a bot route that reaches the stuck spot', owner: 'Play the spot and say whether the fix holds' },
  buildfail: { dims: ['tech.build', 'ship.certification', 'play.playtest', 'story.quests', 'look.sources', 'rights.licenses'], title: (p) => `A build check fails on ${p}`, detail: 'CI stops at this step; nothing after it runs.', agent: 'Fixing the failing step and re-running CI', owner: 'Decide whether to skip the failing check for now' },
  fps: { dims: ['tech.performance', 'ship.certification', 'play.camera', 'look.art', 'story.world', 'vision.scope', 'systems.physics'], title: (p) => `Frame rate dips below 60 in ${p}`, detail: 'The 1 % low falls under the budget in the bench scene.', agent: 'Profiling the slow frames in the bench scene', owner: 'Pick which machine the 60 fps floor applies to' },
  provenance: { dims: ['rights.provenance', 'ship.disclosure', 'look.sources', 'story.canon', 'tech.evidence', 'vision.references'], title: (p) => `Files in ${p} lack a provenance line`, detail: 'Generated files with no record of the service and terms that made them.', agent: 'Writing the missing provenance lines', owner: 'Confirm where the files came from' },
  voice: { dims: ['look.sfx', 'story.dialogue', 'ship.localization', 'rights.licenses'], title: (p) => `Voice lines in ${p} are still TEMP`, detail: 'Placeholder reads are still in the build.', agent: 'Queueing the TEMP lines for recording', owner: 'Book the voice session or accept the TEMP lines' },
  'stale-evidence': { dims: ['tech.evidence', 'play.playtest', 'story.canon', 'look.sources', 'rights.provenance', 'ship.risks'], title: (p) => `The evidence for ${p} is out of date`, detail: 'The newest check ran before the last change.', agent: 'Re-running the checks to refresh the evidence', owner: 'Play it once so the evidence is fresh' },
  'stale-doc': { dims: ['ship.storePage', 'tech.repo', 'story.canon', 'look.sources', 'play.loop'], title: (p) => `The notes for ${p} are out of date`, detail: 'The design notes describe a build that no longer exists.', agent: 'Rewriting the notes from the current build', owner: 'Read the notes and confirm or correct them' },
  desync: { dims: ['look.animation', 'systems.save', 'tech.online', 'story.dialogue', 'ship.certification', 'play.input'], title: (p) => `Sound and picture drift apart in ${p}`, detail: 'Audio and animation fall out of step after a load.', agent: 'Re-timing the clips against the audio', owner: 'Watch the scene and say which timing is right' },
  balance: { dims: ['systems.economy', 'play.difficulty', 'story.quests', 'tech.tests', 'ship.risks'], title: (p) => `The balance is off in ${p}`, detail: 'The balance simulation lands outside its band.', agent: 'Running the balance simulation again', owner: 'Play it and say whether it feels too hard or too easy' },
};
const PLACES: Record<string, string> = {
  vision: 'the pitch demo', play: 'the core loop', look: 'the cutscenes', tech: 'the test scenes',
  ship: 'the release build', rights: 'the asset folders',
};

/** Where a problem sits: a quest for story, a system for systems, a fixed phrase otherwise (picked by the id number). */
function placeOf(p: DeepProblem): string {
  const n = Number(p.id.replace(/\D/g, '')) || 0;
  if (p.area === 'story') {
    const quests = D.acts.flatMap((a) => a.quests).filter((q) => q.state !== 'designed');
    return quests.length ? `the quest ${quests[n % quests.length].name}` : 'a story quest';
  }
  if (p.area === 'systems') return D.systems.length ? `the ${D.systems[n % D.systems.length].name} system` : 'a game system';
  return PLACES[p.area] ?? `the ${p.area} area`;
}

function problemDimension(p: DeepProblem, dims: Record<string, DecisionView>): string {
  const fit = (KINDS[p.kind]?.dims ?? []).find((id) => id.startsWith(`${p.area}.`) && id in dims);
  return fit ?? REAL.find((r) => r.area === p.area)?.id ?? REAL[0].id;
}

const problemTitle = (p: DeepProblem) => (KINDS[p.kind]?.title ?? ((pl: string) => `An open ${p.kind} problem in ${pl}`))(placeOf(p));

export function rankDeepProblems(open: readonly DeepProblem[]): DeepProblem[] {
  const impact = (k: string) => PROBLEM_IMPACT[k] ?? UNLISTED_PROBLEM_IMPACT;
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return [...open].sort((a, b) => Number(a.severity !== 'blocked') - Number(b.severity !== 'blocked')
    || impact(a.kind) - impact(b.kind) || cmp(a.opened, b.opened) || cmp(a.id, b.id));
}

function toBlocker(p: DeepProblem, i: number, dims: Record<string, DecisionView>): Blocker {
  const copy = KINDS[p.kind];
  const human = p.owner === DECIDED_BY_OWNER;
  return {
    id: p.id, rank: i + 1, kind: p.kind, dimension: problemDimension(p, dims), area: p.area, severity: p.severity,
    title: problemTitle(p), ...(copy ? { detail: copy.detail } : {}), owner: p.owner, openedAt: at(p.opened),
    action: { who: p.owner, what: copy ? (human ? copy.owner : copy.agent) : 'Look into it', needsHuman: human, choices: [] },
  };
}

/* ------------------------------------------------------------ history */

type Line = Omit<HistoryEntry, 'id'>;
const HISTORY_VERB: Partial<Record<HistoryKind, string>> = {
  'decision-changed': 'changed', 'decision-confirmed': 'confirmed', 'decision-locked': 'locked',
  'decision-proposed': 'drafted', 'decision-na': 'marked not needed', 'decision-reopened': 'reopened',
};

function historyLines(dims: Record<string, DecisionView>, paired: Map<string, DeepDecision | undefined>, views: StatusSnapshot['views']): Line[] {
  const lines: Line[] = [];
  for (const p of D.problems) {
    const dimension = problemDimension(p, dims);
    lines.push({ at: at(p.opened), who: p.owner, kind: 'problem-opened', dimension, what: `Opened: ${problemTitle(p)}` });
    if (p.fixed) lines.push({ at: at(p.fixed), who: p.owner, kind: 'problem-fixed', dimension, what: `Fixed: ${problemTitle(p)}` });
  }
  for (const r of REAL) {
    const x = paired.get(r.id);
    if (!x) continue;
    const kind: HistoryKind | null = x.state === 'confirmed' ? (x.revisions > 1 ? 'decision-changed' : 'decision-confirmed')
      : x.state === 'locked' ? 'decision-locked' : x.state === 'proposed' ? 'decision-proposed'
        : x.state === 'na' ? 'decision-na' : x.revisions > 0 ? 'decision-reopened' : null;
    if (!kind) continue;
    const verb = HISTORY_VERB[kind] ?? kind;
    lines.push({
      at: at(x.lastChanged, '10:00'), who: x.state === 'proposed' ? DECIDED_BY_AGENT : DECIDED_BY_OWNER, kind, dimension: r.id,
      what: `${r.label} ${verb}${x.revisions > 1 ? ` (revision ${x.revisions})` : ''}`,
    });
  }
  for (const e of D.evidence) {
    lines.push({
      at: at(e.day, '07:00'), who: DECIDED_BY_AGENT, kind: 'evidence-added', dimension: 'tech.evidence',
      what: `Check run ${e.commit}: unit ${e.unitPassed}/${e.unitTotal}, p99 ${e.benchP99ms} ms, CI ${e.ci}`,
    });
  }
  for (const [target, v] of Object.entries(views)) {
    const isDim = target.includes('.');
    lines.push({
      at: v.updatedAt, who: v.by, kind: 'view-set', ...(isDim ? { dimension: target } : {}),
      what: isDim ? `Wrote the ${dims[target]?.label ?? target} sheet` : `Wrote the ${AREAS.find(([id]) => id === target)?.[1] ?? target} room`,
    });
  }
  return lines;
}

/** Newest first, capped; ids count down from the store's line count so the newest has the biggest id. */
function buildHistory(lines: Line[]): HistoryEntry[] {
  const top = Math.max(D.historyEvents, lines.length);
  return lines.map((l, seq) => ({ l, seq }))
    .sort((a, b) => (a.l.at < b.l.at ? 1 : a.l.at > b.l.at ? -1 : b.seq - a.seq))
    .slice(0, HISTORY_LIMIT)
    .map(({ l }, i) => ({ id: top - i, ...l }));
}

/* ------------------------------------------------------------ the snapshot */

export function deepSnapshot(): StatusSnapshot {
  const paired = pairDecisions();
  const dimensions: Record<string, DecisionView> = {};
  for (const r of REAL) dimensions[r.id] = decisionView(r, paired.get(r.id));

  const applying = REAL.filter((r) => dimensions[r.id].state !== 'na');
  const settledIds = applying.filter((r) => SETTLED.includes(dimensions[r.id].state));
  const proven = settledIds.filter((r) => dimensions[r.id].provenance?.evidence).length;

  const blockers = rankDeepProblems(D.problems.filter((p) => p.fixed === null)).map((p, i) => toBlocker(p, i, dimensions));

  const areas: AreaRollup[] = AREAS.map(([id, label]) => {
    const ds = applying.filter((r) => r.area === id).map((r) => dimensions[r.id].state);
    const n = (s: DecisionState) => ds.filter((x) => x === s).length;
    const counts = { open: n('open'), asked: n('asked'), proposed: n('proposed'), confirmed: n('confirmed'), locked: n('locked'), evidenced: n('evidenced'), blocked: n('blocked') };
    const inArea = blockers.filter((b) => b.area === id);
    const status: AreaStatus = ds.length === 0 ? 'na'
      : inArea.some((b) => b.severity === 'blocked') ? 'blocked'
        : inArea.length > 0 ? 'attention'
          : counts.asked > 0 ? 'asked'
            : counts.open + counts.proposed + counts.blocked === 0 ? 'done'
              : counts.confirmed + counts.locked + counts.evidenced === 0 ? 'waiting'
                : 'partial';
    return { id, label, dimensions: ds.length, counts, status };
  });

  const views = deepViews(D, { blockers, ...META });
  const tools = [...new Set(D.assets.map((a) => a.tool))];
  const files = (tool?: string) => D.assets.filter((a) => !tool || a.tool === tool).reduce((s, a) => s + a.files, 0);
  const top = blockers[0];

  return {
    format: STATUS_SNAPSHOT_FORMAT,
    gameId: 'rtai',
    asOf: AS_OF,
    meta: {
      ...META,
      phase: 'Campaign production: Acts 3-4 (projection)',
      launchAt: '2027-11-15T00:00:00.000Z',
      launchLabel: 'Release',
      milestones: D.milestones.slice(0, 8).map((m) => ({ label: m.label, date: m.date, ...(m.done ? { done: true } : {}) })),
      onboardedAt: '2026-12-18T08:24:42.661Z',
      updatedAt: AS_OF,
    },
    readiness: { total: applying.length, settled: settledIds.length, proven, pct: readinessPct(settledIds.length, proven, applying.length) },
    areas,
    dimensions,
    ...(top ? { dominant: { kind: 'blocker' as const, dimension: top.dimension, title: top.title, ...(top.detail ? { detail: top.detail } : {}), blocker: top.id } } : {}),
    blockers,
    history: buildHistory(historyLines(dimensions, paired, views)),
    ranking: STATUS_RANKING_RULE,
    inbox: { pending: 0 },
    assets: { total: files(), byStage: { 'in game': files() }, byCategory: Object.fromEntries(tools.map((t) => [t, files(t)])) },
    views,
  };
}
