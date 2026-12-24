/** A decision with several Studio questions is answered through the open one; closed rounds take no pick, and say so. */
import { describe, expect, it } from 'vitest';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorHall, HallExploration } from '@/lib/floor/types';
import { buildDocket, type Docket, type Entry } from '@/components/floor/hall/docket';
import { accepts } from '@/components/floor/hall/queue';
import { finalPlan, modesOf, newDraft } from '@/components/floor/hall/reply';

const castra = floorFixture('castra-clausa');
const ID = 'castra-clausa:vision.pitch';

function entry(edit: (h: FloorHall, ex: HallExploration) => void): Entry {
  const h = structuredClone(castra.hall);
  const ex = h.explorations.find((x) => x.decisionId === ID);
  if (!ex) throw new Error('fixture exploration missing');
  // No draft of the agent beside it, unless the test adds one.
  const own = h.decisions.find((d) => d.id === ID);
  if (own) Object.assign(own, { state: 'open', proposal: undefined });
  edit(h, ex);
  const e = buildDocket(h, castra.l0).byId.get(ID);
  if (!e) throw new Error('decision missing');
  return e;
}
const older = (ex: HallExploration, state: HallExploration['state']): HallExploration => ({
  ...structuredClone(ex), id: 'ex-older', state, studioStatus: 'answered', rounds: ex.rounds.slice(0, 1).map((r) => ({ ...r, id: 'r-old', variants: r.variants.map((v) => ({ ...v, id: `old-${v.id}` })) })),
});

describe('a decision with a closed Studio question', () => {
  it('sends the pick to the open question, not to the older closed one', () => {
    const e = entry((h, ex) => { h.explorations.unshift(older(ex, 'picked')); });
    const v = e.rounds.at(-1)?.variants[0];
    const plan = finalPlan(e, { ...newDraft(e), pick: v?.id ?? '' });
    const open = castra.hall.explorations.find((x) => x.decisionId === ID);
    expect(plan.write && 'body' in plan.write ? plan.write.body : null).toEqual(expect.objectContaining({ explorationId: open?.id, pickVariantId: open?.rounds.at(-1)?.variants[0].id }));
  });

  it('offers a moved pick and no new round the door would refuse', () => {
    const e = entry((_h, ex) => { ex.state = 'picked'; ex.studioStatus = 'answered'; });
    const pick = finalPlan(e, { ...newDraft(e), pick: e.variants[0].id });
    expect(pick).toMatchObject({ valid: true, write: { door: 'studio/submit', body: { pickVariantId: e.variants[0].id } } });
    expect(pick.label).toMatch(/^Move pick to/);
    expect(modesOf(e).map(([k]) => k)).toEqual(['pick', 'own']);
    expect(finalPlan(e, { ...newDraft(e), mode: 'ask', note: 'warmer' }).write).toBeNull();
  });

  it('records my own answer on the decision itself once the rounds are closed', () => {
    const e = entry((_h, ex) => { ex.state = 'parked'; });
    const own = finalPlan(e, { ...newDraft(e), mode: 'own', note: 'Hand-drawn frames' });
    expect(own.write).toEqual(expect.objectContaining({ door: 'status/actions', body: { kind: 'answer', dimension: 'vision.pitch', value: 'Hand-drawn frames' } }));
    expect(e.bucket).not.toBe('Choose an option');
  });

  it('an open question can be set aside; it then leaves the queue, stays findable and can be taken up again', () => {
    const open = entry(() => {});
    expect(modesOf(open).map(([, n]) => n)).toContain('Set aside');
    const aside = finalPlan(open, { ...newDraft(open), mode: 'park', note: 'After the demo' });
    expect(aside).toMatchObject({ valid: true, label: 'Set aside', write: { door: 'studio/submit', body: { explorationId: open.exploration?.id, park: true, note: 'After the demo' } } });

    const parked = entry((_h, ex) => { ex.state = 'parked'; ex.studioStatus = 'deferred'; });
    expect(parked).toMatchObject({ waiting: false, bucket: 'Set aside', state: 'Set aside' });
    expect(accepts({} as Docket, 'decisions', parked, 'done', new Set())).toBe(true);
    expect(modesOf(parked).map(([, n]) => n)).toEqual(['Note', 'My answer', 'Take up again']);
    expect(finalPlan(parked, { ...newDraft(parked), mode: 'park' }).write).toMatchObject({ body: { park: false } });
  });

  it('a newer draft behind a closed question is confirmed as a draft', () => {
    const e = entry((h, ex) => {
      ex.state = 'picked';
      const d = h.decisions.find((x) => x.id === ID);
      if (d) Object.assign(d, { state: 'proposed', settled: false, answer: undefined, proposal: 'Eight frames a second', blockedBy: [] });
    });
    expect(e.bucket).toBe('Drafts to confirm');
    expect(finalPlan(e, newDraft(e)).write).toEqual(expect.objectContaining({ body: { kind: 'move', dimension: 'vision.pitch', value: 'confirmed', draft: 'Eight frames a second' } }));
  });
});
