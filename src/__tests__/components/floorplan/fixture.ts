/**
 * A hand-built `pof.status-snapshot/3` for the Floor Plan tests: ten areas, a mix of decision states with sources and
 * one evidence line, and three ranked problems - rank 1 Claude Code's move, rank 2 the owner's (with choices), rank 3
 * a named person's. Validated against the contract in `floorplan.test.tsx` so the fixture cannot drift from the wire.
 */
import type { Blocker, DecisionView, StatusSnapshot } from '@pof-std/contracts';

const AREAS: [string, string][] = [
  ['vision', 'Vision'], ['play', 'Play'], ['story', 'World and story'], ['systems', 'Systems'], ['look', 'Look and sound'],
  ['tech', 'Engine and tech'], ['knowhow', 'Know-how and quality'], ['production', 'Production'], ['ship', 'Ship'], ['rights', 'Rights'],
];

const T = '2026-12-10T10:00:00.000Z';
const dv = (area: string, label: string, state: DecisionView['state'], extra: Partial<DecisionView> = {}): DecisionView =>
  ({ area, label, question: `${label}?`, who: 'propose', state, ...extra });

export const DIMENSIONS: Record<string, DecisionView> = {
  'vision.pitch': dv('vision', 'Pitch', 'confirmed', { who: 'ask', answer: 'A lantern-lit mystery', provenance: { decidedBy: 'you', decidedAt: T, source: 'docs/pitch.md' } }),
  'vision.scope': dv('vision', 'Scope', 'locked', { answer: 'A short game', provenance: { decidedBy: 'you', decidedAt: T, source: 'chat' } }),
  'play.genre': dv('play', 'Genre and type', 'evidenced', {
    answer: 'Mystery adventure',
    provenance: { decidedBy: 'Claude Code', decidedAt: T, source: 'design/genre.md', evidence: { name: 'playthrough', runRef: '12', checked: 'chapter 1', passed: true, at: T } },
  }),
  'play.loop': dv('play', 'Core loop', 'proposed', { proposal: 'Search, talk, deduce', reason: 'Fits the pitch' }),
  'story.setting': dv('story', 'Setting', 'confirmed', { answer: 'A harbour town', provenance: { decidedBy: 'Claude Code', source: 'design/world.md' } }),
  'story.dialogue': dv('story', 'Dialogue and voice', 'confirmed', { answer: 'Fully voiced main path', provenance: { decidedBy: 'you', decidedAt: T, source: 'design/voice.md' } }),
  'systems.save': dv('systems', 'Save and load', 'open'),
  'systems.combat': dv('systems', 'Combat', 'na', { reason: 'No fights' }),
  'look.art': dv('look', 'Art direction', 'asked', { who: 'ask' }),
  'tech.engine': dv('tech', 'Engine', 'confirmed', { answer: 'Godot 4', provenance: { decidedBy: 'Claude Code', source: 'project.godot' } }),
  'tech.performance': dv('tech', 'Performance budget', 'confirmed', { answer: '60 fps on desktop', provenance: { decidedBy: 'Claude Code', decidedAt: T, source: 'docs/perf.md' } }),
  'knowhow.tests': dv('knowhow', 'Tests and simulations', 'open'),
  'production.budget': dv('production', 'Budget', 'open', { who: 'ask' }),
  'ship.storePage': dv('ship', 'Store page', 'proposed', { proposal: 'Itch page first' }),
  'rights.ip': dv('rights', 'Original or fan work', 'na', { reason: 'Original' }),
};

const rollup = (id: string, label: string) => {
  const ds = Object.values(DIMENSIONS).filter((d) => d.area === id && d.state !== 'na');
  const c = { open: 0, asked: 0, proposed: 0, confirmed: 0, locked: 0, evidenced: 0, blocked: 0 };
  for (const d of ds) if (d.state in c) c[d.state as keyof typeof c] += 1;
  return { id, label, dimensions: ds.length, counts: c, status: ds.length ? 'partial' as const : 'na' as const };
};

const fps: Blocker = {
  id: 'p-fps', rank: 1, kind: 'fps', dimension: 'tech.performance', area: 'tech', severity: 'attention',
  title: 'Linux runs at 42 fps (target 60)', detail: 'Measured in the performance capture.', cause: 'The fog pass takes 9.8 ms',
  openedAt: '2026-12-12T10:00:00.000Z', action: { who: 'Claude Code', what: 'Profiling the busiest level', needsHuman: false, choices: [] },
};
const voice: Blocker = {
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

export function snapshot(over: Partial<StatusSnapshot> = {}): StatusSnapshot {
  return {
    format: 'pof.status-snapshot/3', gameId: 'lanternfall', asOf: '2026-12-17T10:00:00.000Z',
    meta: { pitch: 'A lantern-lit mystery', engine: 'godot', phase: 'production', launchAt: '2027-04-16T10:00:00.000Z', onboardedAt: T, updatedAt: T },
    readiness: { total: 13, settled: 7, proven: 1, pct: 31 },
    areas: AREAS.map(([id, label]) => rollup(id, label)),
    dimensions: DIMENSIONS,
    dominant: { kind: 'blocker', dimension: 'tech.performance', title: fps.title, detail: fps.detail, blocker: fps.id },
    blockers: [fps, voice, trailer],
    history: [{ id: 3, at: '2026-12-12T10:00:00.000Z', who: 'Claude Code', kind: 'problem-opened', dimension: 'tech.performance', what: 'Problem found: Linux runs at 42 fps (target 60)' }],
    ranking: 'Blocked before needs-attention; then launch impact; then oldest first',
    inbox: { pending: 0 },
    assets: { total: 0, byStage: {}, byCategory: {} },
    ...over,
  };
}
