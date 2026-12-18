/**
 * Dev-only: the views (`StatusViewSchema` blocks) of the deep RTAI projection, one per area plus the `story.cast`
 * sheet, written the way the agent would write them. Pure: every value is derived from `deep-projection.json`
 * (synthetic numbers) or fixed text; no clock, no randomness. `deepFixture.ts` assembles the snapshot around them.
 */
import type { Blocker, StatusView, ViewBlock } from '@pof-std/contracts';

/* ------------------------------------------------------------ the projection's shape */

export interface DeepQuest {
  id: string; name: string; state: 'built' | 'in-progress' | 'designed'; optional: boolean; beats: number;
  estMinutes: number; playtested: boolean; lastEvidence: string | null; boss: string | null;
}
export interface DeepAct { label: string; targetMinutes: number; quests: DeepQuest[] }
export interface DeepBoss { name: string; act: string; state: 'built' | 'in-progress' | 'designed'; phases: number; botEnvelopePass: boolean }
export interface DeepDecision {
  id: string; area: string; state: 'confirmed' | 'locked' | 'open' | 'proposed' | 'na'; revisions: number;
  lastChanged: string; evidenced: boolean; evidenceAgeDays: number | null;
}
export interface DeepProblem {
  id: string; kind: string; area: string; severity: 'blocked' | 'attention'; opened: string; fixed: string | null; owner: string;
}
export interface DeepRun {
  day: string; commit: string; lint: boolean; unitPassed: number; unitTotal: number; scenarios: number;
  scenariosFailed: number; benchP99ms: number; bench1pctLowFps: number; ci: 'green' | 'red';
}
export interface DeepNight { night: string; date: string; lanes: number; calls: number; accepted: number; rejected: number }
export interface DeepAssetMonth { month: string; tool: string; files: number; withProvenance: number }
export interface DeepCastMember { name: string; portrait: boolean; voiceCast: boolean; linesRecorded: number; linesTemp: number; inGame: boolean }
export interface DeepSystem { name: string; state: 'done' | 'partial' | 'todo'; tests: number; lastRegression: string | null }
export interface DeepMilestone { label: string; date: string; done: boolean }
export interface DeepProjection {
  asOf: string; acts: DeepAct[]; bosses: DeepBoss[]; decisions: DeepDecision[]; problems: DeepProblem[];
  evidence: DeepRun[]; nights: DeepNight[]; assets: DeepAssetMonth[]; cast: DeepCastMember[]; systems: DeepSystem[];
  milestones: DeepMilestone[]; historyEvents: number; decisionLogLines: number;
}

/* ------------------------------------------------------------ dates (UTC days, no clock) */

export const AS_OF_DAY = '2027-08-15';
export const AS_OF = `${AS_OF_DAY}T09:00:00.000Z`;
const DAY_MS = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const dayMs = (day: string): number => Date.parse(`${day}T00:00:00.000Z`);
export const addDays = (day: string, n: number): string => new Date(dayMs(day) + n * DAY_MS).toISOString().slice(0, 10);
export const daysBefore = (day: string, ref = AS_OF_DAY): number => Math.round((dayMs(ref) - dayMs(day)) / DAY_MS);
/** "30 Sep" (or "30 Sep 2027" with the year). */
export const fmtDay = (day: string, year = false): string => {
  const [y, m, d] = day.split('-');
  return `${Number(d)} ${MONTHS[Number(m) - 1]}${year ? ` ${y}` : ''}`;
};

/* ------------------------------------------------------------ block shorthands */

type Of<T extends ViewBlock['type']> = Extract<ViewBlock, { type: T }>;
type ItemState = 'done' | 'partial' | 'todo' | 'failing';
const sum = <T>(xs: readonly T[], f: (x: T) => number): number => xs.reduce((s, x) => s + f(x), 0);
const STATE_OF: Record<DeepQuest['state'], ItemState> = { built: 'done', 'in-progress': 'partial', designed: 'todo' };
const groupState = (built: number, started: number, total: number): ItemState =>
  built === total ? 'done' : started > 0 ? 'partial' : 'todo';
const updatedAt = (daysAgo: number): string => `${addDays(AS_OF_DAY, -daysAgo)}T08:00:00.000Z`;

/** A system's line state: its own state, or `failing` when a regression landed in the last 7 days. */
export const systemState = (s: DeepSystem | undefined): ItemState =>
  !s ? 'todo' : s.lastRegression && daysBefore(s.lastRegression) <= 7 ? 'failing' : s.state;

/* ------------------------------------------------------------ the blocks */

function playtime(d: DeepProjection): Of<'progress'> {
  const parts = d.acts.map((a) => {
    const designed = sum(a.quests, (q) => q.estMinutes);
    return { label: a.label, built: sum(a.quests.filter((q) => q.state === 'built'), (q) => q.estMinutes), designed, estimate: Math.max(a.targetMinutes, designed) };
  });
  const estimate = sum(parts, (p) => p.estimate);
  const target = sum(d.acts, (a) => a.targetMinutes);
  const quests = d.acts.flatMap((a) => a.quests);
  return {
    type: 'progress', title: 'Playtime toward the whole game', unit: 'min',
    label: `${quests.filter((q) => q.state === 'built').length} of ${quests.length} quests built`,
    built: sum(parts, (p) => p.built), designed: sum(parts, (p) => p.designed),
    estimate, estimateMax: Math.max(300, Math.round(estimate * 1.1)), parts,
    ...(estimate !== target ? { was: target, wasOn: '2027-03-01' } : {}),
  };
}

function questTally(d: DeepProjection): Of<'tally'> {
  const items = d.acts.filter((a) => a.quests.length > 0).map((a) => {
    const built = a.quests.filter((q) => q.state === 'built').length;
    const started = a.quests.filter((q) => q.state !== 'designed').length;
    const avg = sum(a.quests, (q) => q.estMinutes) / a.quests.length;
    const estimate = built === a.quests.length ? a.quests.length : Math.max(a.quests.length, Math.ceil(a.targetMinutes / avg));
    return {
      label: a.label, designed: a.quests.length, built, estimate, state: groupState(built, started, a.quests.length),
      note: `${a.targetMinutes} min target · ${a.quests.filter((q) => q.optional).length} optional`,
      entries: a.quests.slice(0, 16).map((q) => ({
        label: `${q.name}${q.optional ? ' (optional)' : ''}`, state: STATE_OF[q.state],
        note: `${q.beats} beats · ~${q.estMinutes} min · ${q.playtested ? 'playtested' : 'not playtested'}${q.boss ? ` · boss ${q.boss}` : ''}`,
      })),
    };
  });
  return { type: 'tally', title: 'Quests per act', unit: 'quests', items };
}

function playtestTally(d: DeepProjection): Of<'tally'> {
  const items = d.acts.map((a) => ({ a, built: a.quests.filter((q) => q.state === 'built') })).filter((x) => x.built.length > 0)
    .map(({ a, built }) => {
      const played = built.filter((q) => q.playtested).length;
      return {
        label: a.label, designed: built.length, built: played, state: groupState(played, played, built.length),
        entries: built.slice(0, 16).map((q) => ({
          label: q.name, state: q.playtested ? 'done' as const : 'todo' as const,
          note: q.playtested ? `last evidence ${fmtDay(q.lastEvidence ?? AS_OF_DAY)}`
            : `never played by a person${q.lastEvidence ? ` · bot run ${fmtDay(q.lastEvidence)}` : ''}`,
        })),
      };
    });
  return { type: 'tally', title: 'Quests playtested per act', unit: 'quests', verb: 'playtested', items };
}

function bossTally(d: DeepProjection): Of<'tally'> {
  const items = d.acts.map((a) => ({ a, bs: d.bosses.filter((b) => b.act === a.label) })).filter((x) => x.bs.length > 0)
    .map(({ a, bs }) => {
      const entries = bs.map((b) => ({
        label: b.name, state: b.state === 'built' && !b.botEnvelopePass ? 'failing' as const : STATE_OF[b.state],
        note: `${b.phases} phases · bot envelope ${b.botEnvelopePass ? 'passes' : 'FAILS'}`,
      }));
      const built = bs.filter((b) => b.state === 'built').length;
      const state = entries.some((e) => e.state === 'failing') ? 'failing' as const
        : groupState(built, bs.filter((b) => b.state !== 'designed').length, bs.length);
      return { label: a.label, designed: bs.length, built, state, entries };
    });
  return { type: 'tally', title: 'Bosses per act', unit: 'bosses', items };
}

const lastRuns = (d: DeepProjection, n: number) => d.evidence.slice(-n);
const fpsTrend = (d: DeepProjection): Of<'trend'> => ({
  type: 'trend', title: '1 % low frame rate', unit: 'fps', better: 'up', target: 60,
  points: lastRuns(d, 60).map((r) => ({ at: r.day, value: r.bench1pctLowFps, ...(r.ci === 'red' ? { fail: true } : {}) })),
});

/** The open count each week since the first problem, plus today (so the newest point equals the blocker list). */
function openProblemsTrend(d: DeepProjection): Of<'trend'> {
  const days: string[] = [];
  for (let day = '2026-11-02'; day < AS_OF_DAY; day = addDays(day, 7)) days.push(day);
  days.push(AS_OF_DAY);
  const openOn = (day: string) => d.problems.filter((p) => p.opened <= day && (p.fixed === null || p.fixed > day)).length;
  return { type: 'trend', title: 'Open problems', unit: 'problems', better: 'down', points: days.map((at) => ({ at, value: openOn(at) })) };
}

function provenanceTrend(d: DeepProjection): Of<'trend'> {
  const months = [...new Set(d.assets.map((a) => a.month))];
  const points = months.map((m) => {
    const rows = d.assets.filter((a) => a.month === m);
    const files = sum(rows, (a) => a.files);
    const proven = sum(rows, (a) => Math.min(a.files, Math.max(0, a.withProvenance)));
    return { at: `${m}-01`, value: files > 0 ? Math.round((1000 * proven) / files) / 10 : 100 };
  });
  return { type: 'trend', title: 'AI files with a provenance line', unit: '%', better: 'up', target: 100, points };
}

const CORE_LOOP: [string, string][] = [
  ['Payphone rings', 'A job comes in on the nearest payphone'],
  ['Take the job', 'The target lands on the map and the clock starts'],
  ['Fight or drive', 'Punch through it, or run it in a stolen car'],
  ['Lose the heat', 'Police squads climb the heat ladder until Rivet hides'],
  ['Get paid', 'Pay buys upgrades and bribes for the next job'],
];
const VERBS: [string, string][] = [
  ['Fight', 'Combat'], ['Drive', 'Vehicles'], ['Lose the heat', 'Heat ladder'], ['Swap ghost forms', 'Ghost forms'],
  ['Run the gauntlet', 'Gauntlet mode'], ['Rebind controls', 'Rebinding'],
];
/* eslint-disable no-restricted-syntax -- the hex literals ARE the game's palette (swatch data the page draws), not UI colours */
const PALETTE: [string, string, string][] = [
  ['Paper', '#F2E8D5', 'pavements'], ['Ink', '#1B1517', 'lines'], ['Charcoal', '#514748', 'streets'],
  ['Vermilion', '#E8502A', 'threat'], ['Teal', '#1FB5A8', 'the dead only'], ['Blood', '#A30509', 'blood only'],
  ['Amber', '#EDAB42', 'fire, current'], ['Cop blue', '#3A4766', 'police'],
];
/* eslint-enable no-restricted-syntax */

/* ------------------------------------------------------------ the views */

export interface DeepViewContext { blockers: readonly Blocker[]; pitch: string; genre: string; engine: string }

export function deepViews(d: DeepProjection, ctx: DeepViewContext): Record<string, StatusView> {
  const by = 'Claude Code';
  const sys = (name: string) => d.systems.find((s) => s.name === name);
  const firstBlocker = (kind: string) => ctx.blockers.find((b) => b.kind === kind)?.id;
  const withProblem = (id: string | undefined) => (id ? { problem: id } : {});
  const milestone = (label: string) => d.milestones.find((m) => m.label === label);
  const ms = (label: string): ItemState => (milestone(label)?.done ? 'done' : 'todo');
  const latest = d.evidence[d.evidence.length - 1];
  const progress = playtime(d);
  const quests = d.acts.flatMap((a) => a.quests);

  // Vision: the scope as playtime; the hall asks what the estimate still needs.
  const finale = d.acts[d.acts.length - 1];
  const finaleBoss = d.bosses.find((b) => b.act === finale.label);
  const overrun = (a: DeepAct) => sum(a.quests, (q) => q.estMinutes) - a.targetMinutes;
  const overAct = [...d.acts].sort((a, b) => overrun(b) - overrun(a)).find((a) => overrun(a) > 0);
  const visionAsks: Of<'asks'> = {
    type: 'asks', title: 'What the estimate needs from you', items: [
      { question: `Is the ${finale.label} still about ${finale.targetMinutes} min${finaleBoss ? ` with ${finaleBoss.phases} boss phases` : ''}?`, unlocks: `the ${finale.label} estimate`, dimension: 'vision.scope' },
      ...(overAct ? [{ question: `${overAct.label} is written at ${overAct.targetMinutes + overrun(overAct)} min against a ${overAct.targetMinutes} min target: cut a quest or raise the target?`, unlocks: `the ${overAct.label} estimate and the total`, dimension: 'vision.scope' }] : []),
      { question: 'Do gauntlet runs count toward the playtime on the store page?', unlocks: 'whether the total includes replay minutes', dimension: 'ship.storePage' },
    ],
  };

  // Play: the loop, and how much of the built game a person has actually played.
  const loop = (notes: boolean): Of<'steps'> => ({
    type: 'steps', title: 'Core loop', shape: 'cycle',
    items: CORE_LOOP.map(([label, note]) => ({ label, state: 'done' as const, ...(notes ? { note } : {}) })),
  });
  const nights: Of<'trend'> = {
    type: 'trend', title: 'Overnight calls you accepted', unit: '%', better: 'up', target: 80,
    points: d.nights.filter((n) => n.calls > 0).slice(-40).map((n) => ({ at: n.date, value: Math.round((100 * n.accepted) / n.calls) })),
  };

  // Systems: one line per system, a regression in the last week reads as failing.
  const systems: Of<'checklist'> = {
    type: 'checklist', title: 'Game systems',
    items: d.systems.map((s) => ({ label: s.name, state: systemState(s), evidence: `${s.tests} tests${s.lastRegression ? ` · regression ${fmtDay(s.lastRegression)}` : ''}` })),
  };
  const sampled = d.evidence.filter((_, i) => (d.evidence.length - 1 - i) % 4 === 0).slice(-60);

  // Look: voice lines recorded against the whole script.
  const recorded = sum(d.cast, (c) => c.linesRecorded);
  const lines = sum(d.cast, (c) => c.linesRecorded + c.linesTemp);
  const voice: Of<'progress'> = {
    type: 'progress', title: 'Voice lines recorded', unit: 'lines', verb: 'recorded', label: `${lines - recorded} lines are still TEMP`,
    built: recorded, designed: lines, estimate: lines, firm: true,
  };

  // Tech: frame rate, frame time and what a shipping build still needs.
  const last10 = lastRuns(d, 10);
  const red10 = last10.filter((r) => r.ci === 'red').length;
  const steam = [sys('Achievements'), sys('Steam Cloud')];
  const benchOk = latest.benchP99ms <= 8.3 && latest.bench1pctLowFps >= 60;
  const techList: Of<'checklist'> = {
    type: 'checklist', title: 'Production checklist', source: `${ctx.engine} desktop export`, items: [
      { label: `Engine pinned to ${ctx.engine}`, state: 'done', evidence: 'The project file and the CI image agree' },
      { label: 'CI green on main', state: red10 > 0 ? 'partial' : 'done', evidence: `${10 - red10} of the last 10 runs green · newest ${latest.commit}`, ...(red10 > 0 ? withProblem(firstBlocker('buildfail')) : {}) },
      { label: 'Lint clean', state: latest.lint ? 'done' : 'failing', evidence: `Run ${latest.commit} on ${fmtDay(latest.day)}` },
      { label: 'Frame bench inside the budget', state: benchOk ? 'done' : 'partial', evidence: `p99 ${latest.benchP99ms} ms · 1 % low ${latest.bench1pctLowFps} fps`, ...(benchOk ? {} : withProblem(firstBlocker('fps'))) },
      { label: 'Steam backend (achievements, cloud saves)', state: steam.every((s) => s?.state === 'done') ? 'done' : 'partial', evidence: `${sum(steam, (s) => s?.tests ?? 0)} tests` },
      { label: 'Crash reporting', state: 'partial', evidence: 'Crashes are logged on the machine; nothing is uploaded yet', ...withProblem(firstBlocker('crash')) },
      { label: 'Verified on Steam Deck', state: 'todo', evidence: 'Not run on the device yet' },
      { label: 'Fonts bundled with the game', state: 'done', evidence: 'Open-licence fonts ship inside the export' },
    ],
  };

  // Ship: the milestones, the open-problem curve, the store artifacts.
  const next = d.milestones.find((m) => !m.done);
  const unbuilt = d.acts.filter((a) => a.label === 'Act 3' || a.label === 'Act 4').flatMap((a) => a.quests).filter((q) => q.state !== 'built').length;
  const shipList: Of<'checklist'> = {
    type: 'checklist', title: 'Steam artifacts', source: 'Steamworks release checklist', items: [
      { label: 'Steamworks app created', state: ms('Steamworks app created'), evidence: fmtDay(milestone('Steamworks app created')?.date ?? AS_OF_DAY, true) },
      { label: 'Store page live', state: ms('Store page live'), evidence: fmtDay(milestone('Store page live')?.date ?? AS_OF_DAY, true) },
      { label: 'Capsule art in every size', state: 'done', evidence: 'Header, small, main and library capsules uploaded' },
      { label: 'Trailer', state: 'partial', evidence: 'Cut from Acts 1-2 footage; Acts 3-4 not shot yet' },
      { label: 'Next Fest demo build', state: ms('Next Fest demo build'), evidence: 'Played through Steam Next Fest' },
      { label: 'Achievements', state: systemState(sys('Achievements')), evidence: `${sys('Achievements')?.tests ?? 0} tests` },
      { label: 'Steam Cloud saves', state: systemState(sys('Steam Cloud')), evidence: `${sys('Steam Cloud')?.tests ?? 0} tests` },
      { label: 'Age rating questionnaire', state: 'partial', evidence: 'Drafted, not submitted' },
      { label: 'Steam Deck compatibility review', state: 'todo', evidence: 'Request after the Deck check passes' },
      { label: 'Release build on a beta branch', state: 'todo', evidence: 'After Acts 3-4 content complete' },
    ],
  };

  // Rights: provenance coverage over time, files per tool, the paperwork.
  const tools = [...new Set(d.assets.map((a) => a.tool))];
  const rightsList: Of<'checklist'> = {
    type: 'checklist', title: 'Rights paperwork', items: [
      { label: 'Title cleared for the stores', state: 'done', evidence: 'Search on file, no conflicting mark' },
      { label: 'Satire memo on file', state: 'done', evidence: 'Covers the police and the company parody' },
      { label: 'Privacy policy published', state: 'done', evidence: 'Linked from the store page' },
      { label: 'Licences of engine, fonts and music recorded', state: 'done', evidence: 'One line per dependency' },
      { label: 'AI disclosure on the store page', state: 'partial', evidence: 'Art disclosed; voices not yet named' },
      { label: 'Provenance check in CI', state: 'todo', evidence: 'Files without a provenance line still pass the build', ...withProblem(firstBlocker('provenance')) },
    ],
  };

  return {
    vision: {
      room: [progress],
      hall: [progress, visionAsks, { type: 'text', text: ctx.pitch, quote: true }, {
        type: 'facts', title: 'The game', rows: [
          { label: 'Title', value: 'RTAI: Uprising' }, { label: 'Genre', value: ctx.genre },
          { label: 'Release date', value: fmtDay('2027-11-15', true) },
          { label: 'Scope', value: `${quests.length} quests in ${d.acts.length} acts, ~${progress.estimate} min` },
          { label: 'Engine', value: ctx.engine },
        ],
      }],
      by, updatedAt: updatedAt(3),
    },
    play: {
      room: [loop(false)],
      hall: [loop(true), playtestTally(d), nights, {
        type: 'chips', title: 'What the player does', items: VERBS.map(([label, name]) => ({ label, state: systemState(sys(name)) })),
      }],
      by, updatedAt: updatedAt(2),
    },
    story: {
      room: [questTally(d)],
      hall: [questTally(d), bossTally(d), {
        type: 'asks', title: 'What the story estimate needs', items: [
          { question: `Is the ${finale.label} still ${finale.quests.length} quests with ${finaleBoss?.name ?? 'one boss'} as its only boss?`, unlocks: `the ${finale.label} quest estimate`, dimension: 'story.quests' },
          ...d.bosses.filter((b) => b.state === 'built' && !b.botEnvelopePass).slice(0, 1).map((b) => ({
            question: `${b.name} fails the bot envelope: ship ${b.name} as it is, or wait for a retune?`, unlocks: `the ${b.act} boss row`, dimension: 'systems.combat',
          })),
        ],
      }],
      by, updatedAt: updatedAt(5),
    },
    'story.cast': {
      hall: [{
        type: 'cards', title: 'Cast', items: d.cast.slice(0, 40).map((c, i) => {
          const boss = d.bosses.find((b) => b.name === c.name);
          return {
            name: c.name, role: boss ? `Boss, ${boss.act}` : i === 0 ? 'Player character' : c.inGame ? 'Speaking role in the game' : 'Speaking role, not in the game yet',
            tag: c.inGame ? 'in game' : 'not in game', state: c.inGame && c.voiceCast ? 'done' as const : 'partial' as const,
            lines: [`${c.linesRecorded} lines recorded, ${c.linesTemp} TEMP`, c.portrait ? 'portrait done' : 'no portrait yet', c.voiceCast ? 'voice cast' : 'no voice cast yet'],
          };
        }),
      }],
      by, updatedAt: updatedAt(5),
    },
    systems: {
      room: [systems],
      hall: [systems, {
        type: 'trend', title: 'Unit tests passing', unit: 'tests', better: 'up',
        points: sampled.map((r) => ({ at: r.day, value: r.unitPassed, ...(r.unitPassed < r.unitTotal ? { fail: true } : {}) })),
      }],
      by, updatedAt: updatedAt(1),
    },
    look: {
      room: [voice],
      hall: [voice, {
        type: 'tally', title: 'Voice lines per character', unit: 'lines', verb: 'recorded',
        items: d.cast.filter((c) => c.linesRecorded + c.linesTemp > 0).slice(0, 24).map((c) => ({
          label: c.name, designed: c.linesRecorded + c.linesTemp, built: c.linesRecorded,
          state: c.linesTemp === 0 ? 'done' as const : c.linesRecorded > 0 ? 'partial' as const : 'todo' as const,
          ...(c.voiceCast ? {} : { note: 'no voice cast' }),
        })),
      }, { type: 'swatches', title: 'Riso palette', items: PALETTE.map(([name, color, rule]) => ({ name, color, rule })) }],
      by, updatedAt: updatedAt(8),
    },
    tech: {
      room: [fpsTrend(d)],
      hall: [fpsTrend(d), {
        type: 'trend', title: 'Frame time p99', unit: 'ms', better: 'down', target: 8.3,
        points: lastRuns(d, 60).map((r) => ({ at: r.day, value: r.benchP99ms, ...(r.ci === 'red' ? { fail: true } : {}) })),
      }, techList, {
        type: 'asks', title: 'What the tech plan needs from you', items: [
          { question: 'Which machine is the 60 fps floor for: your desktop or a Steam Deck?', unlocks: 'the performance target and the Deck line', dimension: 'tech.performance' },
          { question: 'May crash reports upload with the player\'s consent, or stay on their machine?', unlocks: 'the crash reporting line', dimension: 'rights.privacy' },
        ],
      }],
      by, updatedAt: updatedAt(1),
    },
    ship: {
      room: [{ type: 'steps', title: 'Milestones', shape: 'spine', items: d.milestones.slice(0, 12).map((m) => ({ label: m.label, state: m.done ? 'done' as const : 'todo' as const, note: fmtDay(m.date, true) })) }],
      hall: [openProblemsTrend(d), shipList, {
        type: 'asks', title: 'What the release date needs from you', items: [
          ...(next ? [{ question: `${next.label} is due ${fmtDay(next.date)} with ${unbuilt} quests not built: keep the date or move Release?`, unlocks: 'the release estimate', dimension: 'ship.milestones' }] : []),
          { question: 'May the weekly agent budget rise for the Act 4 push?', unlocks: 'how many overnight lanes run in September', dimension: 'ship.budget' },
        ],
      }],
      by, updatedAt: updatedAt(4),
    },
    rights: {
      room: [provenanceTrend(d)],
      hall: [provenanceTrend(d), {
        type: 'bars', title: 'Files by tool (all months)', unit: 'files',
        items: tools.slice(0, 40).map((t) => ({ label: t.slice(0, 40), value: sum(d.assets.filter((a) => a.tool === t), (a) => a.files) })),
      }, rightsList],
      by, updatedAt: updatedAt(19),
    },
  };
}
