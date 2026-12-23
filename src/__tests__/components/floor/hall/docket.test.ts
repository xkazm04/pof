import { describe, expect, it } from 'vitest';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorHall, HallDecision, HallExploration } from '@/lib/floor/types';
import { buildDocket, pendingDecisions, queueOf } from '@/components/floor/hall/docket';
import { railOf, tabsOf, DEFAULT_VIEW } from '@/components/floor/hall/queue';

const castra = floorFixture('castra-clausa');
const rtai = floorFixture('rtai');
const pof = floorFixture('pof');

/** Castra's fixture with the camera decision and its Studio round added, as the full read model carries them. */
function castraWithCamera(): FloorHall {
  const h = structuredClone(castra.hall);
  const genre = h.decisions[0];
  const camera: HallDecision = {
    ...genre, id: 'castra-clausa:play.camera', dimension: 'play.camera', area: 'play', areaLabel: 'Play', label: 'Perspective',
    state: 'confirmed', stateLabel: 'Confirmed', settled: true, answer: 'Three-quarter diagonal view', explorationIds: ['ex-cam'],
    history: [{ at: '2026-12-18T15:43:33.308Z', who: 'agent', kind: 'problem', what: 'Filed p-106d00ce' }], options: [], dependsOn: [], blockedBy: [], unblocks: [],
  };
  const ex: HallExploration = {
    id: 'ex-cam', dimension: 'play.camera', decisionId: camera.id, question: 'Which camera?', state: 'picked', studioStatus: 'answered', requests: [], src: [],
    rounds: [{ id: 'r1', n: 1, by: 'agent', blind: false, createdAt: '2026-12-17T10:00:00Z', variants: ['A', 'B', 'C'].map((l) => ({
      id: `v-${l}`, label: l, kind: 'image' as const, summary: `${l} view`, recommended: false, verdict: 'none' as const, picked: l === 'C',
      media: [{ path: `media/img/v-${l}-1.webp`, kind: 'image' as const, bytes: 10, width: 1024, height: 576 }],
    })) }],
  };
  h.decisions.push(camera);
  h.explorations.push(ex);
  return h;
}

describe('the Hall docket', () => {
  it('builds one entry per record, with the url kind the deep link uses', () => {
    const d = buildDocket(castra.hall, castra.l0);
    expect(d.entries.length).toBe(castra.hall.decisions.length + castra.hall.voice.length + castra.hall.operations.length);
    expect(new Set(d.entries.map((e) => e.urlKind))).toEqual(new Set(['decision', 'operation']));
    expect(d.voices.length).toBe(0);
  });

  it('a game with no decision source says so instead of counting 0', () => {
    const d = buildDocket(pof.hall, pof.l0);
    expect(d.hasDecisionSource).toBe(false);
    expect(tabsOf(d, new Set()).map((t) => t.id)).toEqual(['queue', 'ops']);
    const stale = d.ops.filter((e) => e.stale);
    expect(stale.length).toBeGreaterThan(0);
    expect(stale[0].sub).toMatch(/failures? · \d+d old/);
  });

  it('a conflict finds both answers from the data, with a real study for each choice', () => {
    const d = buildDocket(castraWithCamera(), castra.l0);
    const conflict = d.byId.get('castra-clausa:problem:p-106d00ce');
    expect(conflict?.choices.map((c) => c.title)).toEqual(['Three-quarter view', 'Keep side view']);
    expect(conflict?.otherId).toBe('castra-clausa:play.camera');
    expect(conflict?.choices[0].study?.picked).toBe(true);
    expect(conflict?.choices[1].study?.picked).toBe(false);
    expect(conflict?.choices[0].baseId).toBe('castra-clausa:play.camera');
    expect(conflict?.choices[1].baseId).toBe('castra-clausa:play.genre');
    expect(conflict?.name).toBe('Choose which camera the genre means');
  });

  it('the queue puts conflicts first and leaves recorded matters out', () => {
    const d = buildDocket(castra.hall, castra.l0);
    const q = queueOf(d, new Set());
    expect(q[0].choices.length).toBeGreaterThan(0);
    expect(queueOf(d, new Set([q[0].id])).some((e) => e.id === q[0].id)).toBe(false);
    expect(pendingDecisions(d, new Set())).toBe(castra.hall.decisions.filter((x) => !x.settled).length);
  });

  it('casting keeps TEMP lines apart from the candidates', () => {
    const d = buildDocket(rtai.hall, rtai.l0);
    const temp = d.voices.find((e) => e.voice?.state === 'temp');
    const cast = d.voices.find((e) => e.voice?.state === 'picked');
    expect(temp?.temp.every((t) => !!t.line)).toBe(true);
    expect(cast?.voiceRounds[0].takes.every((t) => !t.line && !!t.audio)).toBe(true);
    expect(cast?.bucket).toBe('Auditions');
  });

  it('search finds across sections and groups by section', () => {
    const d = buildDocket(rtai.hall, rtai.l0);
    const r = railOf(d, { ...DEFAULT_VIEW, search: 'dent' }, new Set());
    expect(r.visible.some((e) => e.id === 'rtai:voice:dent')).toBe(true);
    expect(r.groups.map((g) => g.label)).toContain('Casting');
  });
});

describe('a pick that was kept', () => {
  it('stays on its choice when the agent reorders the choices', () => {
    const h = structuredClone(castra.hall);
    const id = 'castra-clausa:problem:p-106d00ce';
    const second = buildDocket(h, castra.l0).byId.get(id)?.choices[1];
    const action = h.operations.find((o) => o.id === id)?.action as { choices: unknown[] };
    action.choices.reverse();
    expect(buildDocket(h, castra.l0).byId.get(id)?.choices.find((c) => c.id === second?.id)?.title).toBe(second?.title);
  });
});
