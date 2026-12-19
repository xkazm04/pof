/**
 * A hand-built `pof.status-snapshot/4` for the Floor Plan v2 tests: the eight areas, a mix of decision states with
 * sources and one evidence line, four ranked problems (rank 1 Claude Code's, rank 2 the owner's with choices, rank 3 a
 * named person's, rank 4 the owner's without choices), a launch with milestones, history since onboarding, and views:
 * tech (room figure + checklist, hall checklist + facts), story (room figure + spine, hall spine with sub-steps), look
 * (room images + provider cards, hall images, cards, swatches, bars) and `story.cast` (a cast sheet in the hall).
 * Vision has no view, so its room falls back to decision chips. Validated against the contract in the tests.
 */
import {
  readinessPct, type Blocker, type DecisionView, type HistoryEntry, type Production, type StatusSnapshot, type StatusView, type Thought, type WorkRun,
} from '@pof-std/contracts';

export const AREAS: [string, string][] = [
  ['vision', 'Vision'], ['play', 'Play'], ['story', 'World and story'], ['systems', 'Systems'],
  ['look', 'Look and sound'], ['tech', 'Engine and tech'], ['ship', 'Ship and production'], ['rights', 'Rights'],
];

export const ONBOARDED = '2026-12-10T10:00:00.000Z';
const T = ONBOARDED;
const dv = (area: string, label: string, state: DecisionView['state'], extra: Partial<DecisionView> = {}): DecisionView =>
  ({ area, label, question: `${label}?`, who: 'propose', state, ...extra });
const drafted = (area: string, label: string, proposal: string, source = 'design/notes.md') =>
  dv(area, label, 'proposed', { proposal, provenance: { decidedBy: 'Claude Code', decidedAt: T, source } });

export const DIMENSIONS: Record<string, DecisionView> = {
  'vision.pitch': dv('vision', 'Pitch', 'confirmed', { who: 'ask', answer: 'A lantern-lit mystery', provenance: { decidedBy: 'you', decidedAt: T, source: 'docs/pitch.md' } }),
  'vision.scope': dv('vision', 'Scope', 'locked', { answer: 'A short game', provenance: { decidedBy: 'you', decidedAt: T, source: 'chat' } }),
  'vision.audience': drafted('vision', 'Audience', 'Adults who like slow mysteries'),
  'play.genre': dv('play', 'Genre and type', 'evidenced', {
    answer: 'Mystery adventure',
    provenance: { decidedBy: 'Claude Code', decidedAt: T, source: 'design/genre.md', evidence: { name: 'playthrough', runRef: '12', checked: 'chapter 1', passed: true, at: T } },
  }),
  'play.loop': drafted('play', 'Core loop', 'Search, talk, deduce'),
  'story.setting': dv('story', 'Setting', 'confirmed', { answer: 'A harbour town', provenance: { decidedBy: 'Claude Code', source: 'design/world.md' } }),
  'story.dialogue': dv('story', 'Dialogue and voice', 'confirmed', { answer: 'Fully voiced main path', provenance: { decidedBy: 'you', decidedAt: T, source: 'design/voice.md' } }),
  'story.cast': drafted('story', 'Characters', 'Ines, who wants to know who lit the fire; the keeper; the harbour master', 'pitch.md:65'),
  'story.structure': drafted('story', 'Structure', 'Prologue, three chapters, an ending'),
  'systems.save': dv('systems', 'Save and load', 'open'),
  'systems.combat': dv('systems', 'Combat', 'na', { reason: 'No fights' }),
  'look.art': dv('look', 'Art direction', 'asked', { who: 'ask' }),
  'look.sources': drafted('look', 'Asset sources', 'Images from an image model, voices from a voice service'),
  'tech.engine': dv('tech', 'Engine', 'confirmed', { answer: 'Godot 4', provenance: { decidedBy: 'Claude Code', source: 'project.godot' } }),
  'tech.performance': dv('tech', 'Performance budget', 'confirmed', { answer: '60 fps on desktop', provenance: { decidedBy: 'Claude Code', decidedAt: T, source: 'docs/perf.md' } }),
  'tech.platforms': drafted('tech', 'Platforms', 'Windows and Steam Deck'),
  'ship.storePage': drafted('ship', 'Store page', 'Itch page first'),
  'ship.price': dv('ship', 'Price', 'confirmed', { answer: '9.99', provenance: { decidedBy: 'you', decidedAt: T, source: 'chat' } }),
  'rights.ip': dv('rights', 'Original or fan work', 'na', { reason: 'Original' }),
  'rights.licences': drafted('rights', 'Licences', 'Godot MIT only'),
};

const rollup = (id: string, label: string) => {
  const ds = Object.values(DIMENSIONS).filter((d) => d.area === id && d.state !== 'na');
  const c = { open: 0, asked: 0, proposed: 0, confirmed: 0, locked: 0, evidenced: 0, blocked: 0 };
  for (const d of ds) if (d.state in c) c[d.state as keyof typeof c] += 1;
  return { id, label, dimensions: ds.length, counts: c, status: ds.length ? 'partial' as const : 'na' as const };
};

export const fps: Blocker = {
  id: 'p-fps', rank: 1, kind: 'fps', dimension: 'tech.performance', area: 'tech', severity: 'attention',
  title: 'Linux runs at 42 fps (target 60)', detail: 'Measured in the performance capture.', cause: 'The fog pass takes 9.8 ms',
  openedAt: '2026-12-12T10:00:00.000Z', action: { who: 'Claude Code', what: 'Profiling the busiest level', needsHuman: false, choices: [] },
};
export const voice: Blocker = {
  id: 'p-voice', rank: 2, kind: 'novoice', dimension: 'story.dialogue', area: 'story', severity: 'attention',
  title: 'Ines has no voice yet', cause: 'No voice actor is booked; all lines are written', openedAt: '2026-12-05T10:00:00.000Z',
  action: {
    who: 'you', what: 'Cast a voice for Ines', needsHuman: true,
    choices: [
      { label: 'Cast an actor', then: 'You pick from 3 shortlisted actors; booking takes about 2 weeks' },
      { label: 'Let Claude Code generate one', then: 'A synthetic voice is drafted today for you to approve' },
    ],
  },
};
const trailer: Blocker = {
  id: 'p-trailer', rank: 3, kind: 'trailer', dimension: 'ship.storePage', area: 'ship', severity: 'attention',
  title: 'Trailer missing', openedAt: '2026-12-01T10:00:00.000Z', owner: 'Tom',
  action: { who: 'Tom', what: 'Cut a trailer', needsHuman: true, choices: [] },
};
const deck: Blocker = {
  id: 'p-deck', rank: 4, kind: 'fps', dimension: 'tech.platforms', area: 'tech', severity: 'attention',
  title: 'Nothing has been measured on a real Steam Deck', openedAt: '2026-12-11T10:00:00.000Z',
  action: { who: 'you', what: 'Book a Deck test', needsHuman: true, choices: [] },
};

const at = (day: number, h = 10) => `2026-12-${String(day).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00.000Z`;
/** Newest first, as the snapshot carries it. */
export const HISTORY: HistoryEntry[] = [
  { id: 8, at: at(16), who: 'Claude Code', kind: 'inbox-settled', dimension: 'ship.price', to: 'applied', what: 'Applied: Price is 9.99' },
  { id: 7, at: at(15), who: 'Claude Code', kind: 'assets-imported', what: 'Imported 2,115 assets from the provenance log' },
  { id: 6, at: at(12), who: 'Claude Code', kind: 'problem-opened', dimension: 'tech.performance', what: 'Problem found: Linux runs at 42 fps (target 60)' },
  { id: 5, at: at(11, 12), who: 'Claude Code', kind: 'problem-opened', dimension: 'tech.platforms', what: 'Problem found: no Deck test' },
  { id: 4, at: at(11), who: 'Claude Code', kind: 'decision-proposed', dimension: 'story.cast', what: 'Drafted Characters' },
  { id: 3, at: at(10, 13), who: 'Claude Code', kind: 'decision-proposed', dimension: 'play.loop', what: 'Drafted Core loop' },
  { id: 2, at: at(10, 12), who: 'Claude Code', kind: 'decision-proposed', dimension: 'vision.audience', what: 'Drafted Audience' },
  { id: 1, at: at(9), who: 'Claude Code', kind: 'meta-set', what: 'Registered the game' },
];

/** A swatch's colour is the game's own data (`#rrggbb` on the wire), not a Poof colour. */
const rgb = (hex6: string) => `#${hex6}`;
const V = (v: Omit<StatusView, 'by' | 'updatedAt'>): StatusView => ({ ...v, by: 'Claude Code', updatedAt: T });
export const VIEWS: Record<string, StatusView> = {
  tech: V({
    room: [
      { type: 'figure', value: '3/5', unit: 'ready', label: 'Production-ready on Godot' },
      { type: 'checklist', items: [
        { label: 'Version pinned', state: 'done' }, { label: 'Export presets', state: 'done' },
        { label: 'Perf regressed', state: 'failing', problem: 'p-fps' }, { label: 'Deck run', state: 'todo', problem: 'p-deck' },
        { label: 'Crash reports opt-in', state: 'decided' },
      ] },
    ],
    hall: [
      { type: 'checklist', title: 'Production-ready on Godot', source: 'Godot knowledge pack', items: [
        { label: 'Engine version pinned', state: 'done', evidence: 'Godot 4.7.2' },
        { label: 'Export presets for Windows and Linux', state: 'done', evidence: '10 export presets' },
        { label: 'Performance inside budget', state: 'failing', evidence: 'Night 42 slowed crowded fights', problem: 'p-fps' },
        { label: 'Measured on a real Steam Deck', state: 'todo', evidence: 'never run on a Deck', problem: 'p-deck' },
        { label: 'Crash reports opt-in', state: 'decided', evidence: 'player data: none by default' },
      ] },
      { type: 'facts', title: 'Engine · pinned', rows: [{ label: 'boot', value: 'boot/main.tscn' }, { label: 'platforms', value: 'Windows PC, Steam Deck' }] },
    ],
  }),
  story: V({
    room: [
      { type: 'figure', value: '1', unit: 'quest built' },
      { type: 'steps', shape: 'spine', items: [
        { label: 'Prologue', state: 'done' }, { label: 'Chapter 1', state: 'done', steps: [{ label: 'Docks' }, { label: 'Lighthouse' }] },
        { label: 'Chapter 2', state: 'failing', note: 'no outline' }, { label: 'Ending', state: 'missing', note: 'empty' },
      ] },
    ],
    hall: [
      { type: 'steps', title: 'The story so far', shape: 'spine', items: [
        { label: 'Prologue', state: 'done', image: { asset: 'prologue-1' } },
        { label: 'Chapter 1', state: 'done', image: { path: 'art/ch1.png' }, steps: [{ label: 'Docks', state: 'done' }, { label: 'Lighthouse', state: 'done' }] },
        { label: 'Chapter 2', state: 'failing', note: 'no agreed outline' }, { label: 'Ending', state: 'missing', note: 'nothing yet' },
      ] },
      { type: 'text', text: 'The keeper lies about the fire.', quote: true },
    ],
  }),
  look: V({
    room: [
      { type: 'images', items: [{ ref: { asset: 'ines-portrait' }, label: 'Ines', tag: 'in game' }, { ref: { path: 'art/ghost.png' }, label: 'Ghost', tag: 'art target' }] },
      { type: 'cards', items: [{ name: 'Image model', role: 'art' }, { name: 'Voice service', role: 'voices' }] },
    ],
    hall: [
      { type: 'images', title: 'Art', items: [{ ref: { asset: 'ines-portrait' }, label: 'Ines', tag: 'in game' }, { ref: { path: 'art/ghost.png' }, label: 'Ghost', tag: 'art target' }] },
      { type: 'cards', title: 'Asset sources', items: [{ name: 'Image model', role: 'art', lines: ['Drawings cut into parts'] }, { name: 'Voice service', role: 'voices', lines: ['23 voice lines'] }] },
      { type: 'swatches', title: 'Palette', items: [{ name: 'Ink', color: rgb('1a1a1a'), rule: 'base' }, { name: 'Teal', color: rgb('3fb58f'), rule: 'ghosts only' }] },
      { type: 'bars', title: 'Sound effects', items: [{ label: 'foes', value: 10 }, { label: 'impacts', value: 5, highlight: true }] },
    ],
  }),
  'story.cast': V({
    hall: [{ type: 'cards', title: 'Cast', items: [
      { name: 'Ines', role: 'the player', image: { asset: 'ines-portrait' }, tag: 'in game', lines: ['Profile written'] },
      { name: 'The keeper', role: 'antagonist', state: 'missing', lines: ['No profile'] },
    ] }],
  }),
};

export function snapshot(over: Partial<StatusSnapshot> = {}): StatusSnapshot {
  const live = Object.values(DIMENSIONS).filter((d) => d.state !== 'na');
  const settled = live.filter((d) => ['confirmed', 'locked', 'evidenced'].includes(d.state)).length;
  const proven = live.filter((d) => d.state === 'evidenced').length;
  return {
    format: 'pof.status-snapshot/4', gameId: 'lanternfall', asOf: '2026-12-17T10:00:00.000Z',
    meta: {
      pitch: 'A lantern-lit mystery', engine: 'godot', phase: 'production', launchAt: '2027-04-16T10:00:00.000Z', launchLabel: 'Next Fest',
      milestones: [{ label: 'Chapter 2 outline', date: '2027-01-31' }, { label: 'Demo playable', date: '2027-03-15' }],
      onboardedAt: ONBOARDED, updatedAt: T,
    },
    readiness: { total: live.length, settled, proven, pct: readinessPct(settled, proven, live.length) },
    areas: AREAS.map(([id, label]) => rollup(id, label)),
    dimensions: DIMENSIONS,
    dominant: { kind: 'blocker', dimension: 'tech.performance', title: fps.title, detail: fps.detail, blocker: fps.id },
    blockers: [fps, voice, trailer, deck],
    history: HISTORY,
    ranking: 'Blocked before needs-attention; then launch impact; then oldest first',
    inbox: { pending: 0 },
    assets: { total: 2115, byStage: {}, byCategory: {} },
    views: VIEWS,
    ...over,
  };
}

/**
 * What the game is made of (`snap.production`), for the Story / Characters / Art / Sound / Tech rooms: three acts (the
 * Prologue's beats all built, Act 1 partly, Act 2 with no beats and no debut), Ines complete, the keeper partial (sound
 * n/a), the harbour master with sound never planned (so never complete, first appearing in Act 1 though listed Act 2
 * first), the ghost in no act; two art groups (environments, the Docks with a picture; props) and one sound group
 * (music); indicators: the engine version, frame rate on two devices (Windows just misses, the Deck misses), the build
 * size (meets) and a test count (no target).
 */
export const PRODUCTION: Production = {
  by: 'Claude Code', updatedAt: T,
  acts: [
    { id: 'prologue', label: 'Prologue', minutes: 10, beats: [{ label: 'Wake at the lighthouse', state: 'done' }, { label: 'Light the lantern', state: 'done' }] },
    { id: 'act-1', label: 'Act 1', minutes: 40, summary: 'Ines asks the docks who lit the fire.', beats: [
      { label: 'Talk to the keeper', state: 'done' }, { label: 'Search the docks', state: 'partial', note: 'no night variant' },
      { label: 'The harbour master lies', state: 'todo' }, { label: 'Cut chase', state: 'na' },
    ] },
    { id: 'act-2', label: 'Act 2' },
  ],
  characters: [
    { id: 'ines', name: 'Ines', role: 'the player', acts: ['prologue', 'act-1'], facets: {
      visual: { items: [{ label: 'Portrait', state: 'done' }, { label: 'Sprite sheet', state: 'done', note: '8 facings' }] },
      animation: { items: [{ label: 'Walk', state: 'done' }] },
      sound: { items: [{ label: 'Voice lines', state: 'done', note: '23 lines' }] },
    } },
    { id: 'keeper', name: 'The keeper', role: 'antagonist', acts: ['act-1'], facets: {
      visual: { items: [{ label: 'Portrait', state: 'partial', note: 'TEMP' }, { label: 'Sprite sheet', state: 'todo' }] },
      animation: { items: [{ label: 'Idle', state: 'todo' }] },
      sound: { items: [{ label: 'Voice', state: 'na' }] },
    } },
    { id: 'harbour-master', name: 'The harbour master', acts: ['act-2', 'act-1'], facets: {
      visual: { items: [{ label: 'Portrait', state: 'done' }] },
      animation: { items: [{ label: 'Idle', state: 'done' }] },
    } },
    { id: 'ghost', name: 'The ghost', acts: [], facets: { visual: { items: [{ label: 'Concept', state: 'todo' }] } } },
  ],
  inventory: [
    { id: 'backgrounds', room: 'art', kind: 'environments', label: 'Backgrounds', items: [
      { name: 'Docks', state: 'done', act: 'act-1', image: { path: 'art/docks.png' } }, { name: 'Lighthouse', state: 'partial', note: 'no night variant' }, { name: 'Harbour', state: 'todo' },
    ] },
    { id: 'props', room: 'art', kind: 'props', label: 'Props', items: [{ name: 'Lantern', state: 'done' }] },
    { id: 'music', room: 'sound', kind: 'music', label: 'Music', items: [{ name: 'Main theme', state: 'done' }, { name: 'Night loop', state: 'todo', note: 'needs a composer' }] },
  ],
  metrics: [
    { id: 'engine', label: 'Godot', kind: 'stack', value: '4.7.2', at: T },
    { id: 'fps-win', label: 'Frame rate', kind: 'perf', value: 58, unit: 'fps', target: 60, better: 'higher', device: 'Windows', at: T,
      history: [{ at: '2026-12-14T10:00:00.000Z', value: 50 }, { at: '2026-12-15T10:00:00.000Z', value: 55 }] },
    { id: 'fps-deck', label: 'Frame rate', kind: 'perf', value: 42, unit: 'fps', target: 60, better: 'higher', device: 'Steam Deck', at: T },
    { id: 'build-size', label: 'Build', kind: 'size', value: 412, unit: 'MB', target: 500, better: 'lower', note: 'export of night 42', at: T,
      history: [{ at: '2026-12-15T10:00:00.000Z', value: 430 }] },
    { id: 'tests', label: 'Tests passing', kind: 'quality', value: 118, at: T },
  ],
};

const AS_OF = '2026-12-17T10:00:00.000Z';
const before = (min: number) => new Date(Date.parse(AS_OF) - min * 60_000).toISOString();
/** Work runs against the fixture's `asOf`: one fresh running, one running but silent for 3 h (quiet), one paused, one done today, one failed three days ago, two planned. */
export const WORK: WorkRun[] = [
  { id: 'w-run', title: 'Cutting Act 2 sprites', by: 'Claude Code', state: 'running', room: 'art', note: '4 of 9 cut', startedAt: before(90), updatedAt: before(30) },
  { id: 'w-quiet', title: 'Balancing the night shop', by: 'Codex', state: 'running', startedAt: before(400), updatedAt: before(180) },
  { id: 'w-paused', title: 'Voice casting', by: 'Claude Code', state: 'paused', room: 'sound', startedAt: before(600), updatedAt: before(500) },
  { id: 'w-done', title: 'Prologue polish', by: 'Claude Code', state: 'done', startedAt: before(600), updatedAt: before(300), endedAt: before(300) },
  { id: 'w-old', title: 'Deck export', by: 'Claude Code', state: 'failed', note: 'no device', startedAt: before(4400), updatedAt: before(4320), endedAt: before(4320) },
  { id: 'w-plan2', title: 'Record the night loop', by: 'Claude Code', state: 'planned', room: 'sound', startedAt: before(20), updatedAt: before(20) },
  { id: 'w-plan1', title: 'Light the Act 2 docks', by: 'Codex', state: 'planned', room: 'art', note: 'after the sprites', startedAt: before(240), updatedAt: before(240) },
];

/** The fixture with the production and the work written. */
export const producedSnapshot = (over: Partial<StatusSnapshot> = {}) => snapshot({ production: PRODUCTION, work: WORK, ...over });

/**
 * The owner's thoughts (spark floor-plan-dispatch): Sir Aldric running in Characters (part 2 of 3, part 1 approved),
 * the lighthouse quest waiting for review in Story (one text item and one pick item over Decision Studio exploration
 * `ex-quest-art`), and a stuck device thought in Tech (its turn budget ran out).
 */
export const THOUGHTS: Thought[] = [
  {
    id: 't-0000000a', kind: 'character', text: 'A knight who switches sides in Act 2, with his own sword and a voice.', title: 'Sir Aldric, the turncoat knight',
    room: 'characters', state: 'running', partIndex: 1, workRunId: 'w-t-a', createdAt: before(120), updatedAt: before(15),
    parts: [
      { index: 0, id: 'concept', title: 'Concept', gate: 'review', state: 'approved', updatedAt: before(60),
        items: [{ id: 'lore', label: 'Lore idea', type: 'text', text: 'A knight of the **harbour guard**.\n- Loyal to the keeper\n- Turns in Act 2' }] },
      { index: 1, id: 'animations', title: 'Animations', gate: 'auto', state: 'running', items: [], updatedAt: before(15) },
      { index: 2, id: 'in-game', title: 'In the game', gate: 'review', state: 'todo', items: [], updatedAt: before(120) },
    ],
  },
  {
    id: 't-0000000b', kind: 'quest', text: 'A quest where Ines relights the old lighthouse.\nShe needs the keeper\'s key.\nThe fog lifts after.\nThen the ships return.',
    title: 'Relight the old lighthouse', room: 'story', state: 'review', partIndex: 0, workRunId: 'w-t-b', createdAt: before(300), updatedAt: before(40),
    parts: [
      { index: 0, id: 'outline', title: 'Quest outline', gate: 'review', state: 'review', updatedAt: before(40), items: [
        { id: 'beats', label: 'Beats', type: 'text', text: '## Beats\n1. Find the key\n2. Climb the tower\n3. Light the lamp' },
        { id: 'art', label: 'Art concept', type: 'image', text: 'Three takes on the lit tower', explorationId: 'ex-quest-art' },
      ] },
      { index: 1, id: 'build', title: 'Build the quest', gate: 'review', state: 'todo', items: [], updatedAt: before(300) },
    ],
  },
  {
    id: 't-0000000c', kind: 'device', text: 'Make the game run on the Steam Deck at 60 fps.', title: 'Steam Deck at 60 fps', room: 'tech',
    state: 'stuck', partIndex: 0, reason: 'Part 1 used its 40 turns without handing anything in.', workRunId: 'w-t-c',
    createdAt: before(500), updatedAt: before(200),
    parts: [{ index: 0, id: 'fit', title: 'Fit the recipe', gate: 'review', state: 'stuck', items: [], updatedAt: before(200) }],
  },
];

/** The produced fixture with the three thoughts in the snapshot. */
export const thoughtSnapshot = (over: Partial<StatusSnapshot> = {}) => producedSnapshot({ thoughts: THOUGHTS, ...over });
