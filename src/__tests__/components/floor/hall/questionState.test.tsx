/** A Studio question says where it stands: no options yet, reopened by the agent, picked and answered differently since. */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorHall, HallDecision, HallExploration } from '@/lib/floor/types';
import { buildDocket, type Entry } from '@/components/floor/hall/docket';
import { NoOptions, QuestionNotice } from '@/components/floor/hall/QuestionState';
import { finalPlan, modesOf, newDraft } from '@/components/floor/hall/reply';
import type { MatterProps } from '@/components/floor/hall/parts';

afterEach(cleanup);
const castra = floorFixture('castra-clausa');
const ID = 'castra-clausa:vision.pitch';

function entry(edit: (h: FloorHall, ex: HallExploration, d: HallDecision) => void): Entry {
  const h = structuredClone(castra.hall);
  const ex = h.explorations.find((x) => x.decisionId === ID)!;
  const d = h.decisions.find((x) => x.id === ID)!;
  Object.assign(d, { state: 'open', settled: false, proposal: undefined, answer: undefined, answeredAt: undefined });
  Object.assign(ex, { state: 'exploring', studioStatus: 'waiting-on-you' });
  edit(h, ex, d);
  return buildDocket(h, castra.l0).byId.get(ID)!;
}
const props = (e: Entry) => ({ e, q: newDraft(e), update: () => {}, recorded: undefined }) as unknown as MatterProps;

describe('a question without options', () => {
  it('shows who asked and when, and waits for the agent, not the owner', () => {
    const e = entry((_h, ex) => { ex.rounds = []; ex.openedBy = 'claude'; });
    expect(e).toMatchObject({ waiting: false, state: 'No options yet', bucket: 'With the agent' });
    render(<NoOptions {...props(e)} />);
    expect(screen.getByRole('heading').textContent).toBe(e.exploration?.question);
    expect(document.querySelector('[data-role="hall-no-options"]')?.textContent).toMatch(/Asked by claude on .+No options are up yet: they wait for the agent\./);
  });

  it('keeps a waiting draft answerable, and then it waits for the owner', () => {
    const e = entry((_h, ex, d) => { ex.rounds = []; d.proposal = 'Hold the gate at night'; d.state = 'proposed'; });
    expect(e.waiting).toBe(true);
    expect(modesOf(e)[0]).toEqual(['pick', 'Confirm draft']);
    expect(finalPlan(e, newDraft(e))).toMatchObject({ valid: true, label: 'Confirm draft', write: { door: 'status/actions' } });
    render(<NoOptions {...props(e)} />);
    expect(screen.getByText('Hold the gate at night')).toBeTruthy();
  });

  it('once confirmed, the decision is settled and does not wait', () => {
    const e = entry((_h, ex, d) => { ex.rounds = []; Object.assign(d, { state: 'confirmed', settled: true, answer: 'Done', answeredAt: '2099-01-01T00:00:00.000Z' }); });
    expect(e).toMatchObject({ waiting: false, bucket: 'Settled' });
  });
});

describe('a settled decision', () => {
  it('asked about again is shown as a request to reopen it, and waits once it has options', () => {
    const e = entry((_h, ex, d) => { Object.assign(d, { state: 'confirmed', settled: true, answer: 'A siege', answeredAt: '2000-01-01T00:00:00.000Z' }); });
    expect(e).toMatchObject({ waiting: true, state: 'Agent asks to reopen', bucket: 'Asked to reopen' });
    render(<QuestionNotice e={e} />);
    expect(screen.getByText(/The agent asks to reopen this\. You settled it: .A siege./)).toBeTruthy();
  });

  it('answered differently since the pick: the old pick is not shown as current, and can be made the answer again', () => {
    const e = entry((_h, ex, d) => {
      const v = ex.rounds.at(-1)!.variants[0];
      v.picked = true;
      Object.assign(ex, { state: 'picked', studioStatus: 'answered', pickedVariantId: v.id, superseded: { answer: 'A raid' } });
      Object.assign(d, { state: 'confirmed', settled: true, answer: 'A raid' });
    });
    expect(e.variants.filter((v) => v.picked)).toEqual([]);
    const old = e.variants.find((v) => v.pickedEarlier)!;
    render(<QuestionNotice e={e} />);
    expect(screen.getByText(/answered differently since\. The answer now: .A raid./)).toBeTruthy();
    expect(finalPlan(e, { ...newDraft(e), pick: old.id }).label).toBe(`Make ${old.ref} the answer`);
  });
});

describe('marks saved without a pick or a note', () => {
  it('says the question stays, on the entry and before Enter', () => {
    const e = entry((_h, ex) => { ex.rounds.at(-1)!.variants[0].verdict = 'keep'; });
    expect(e.waiting).toBe(true);
    expect(e.sub).toMatch(/Marks saved, still waits$/);
    const v = e.variants[0];
    expect(finalPlan(e, { ...newDraft(e), marks: { [v.id]: 'drop' } }).says).toMatch(/Nothing is picked, and the question stays on your list/);
  });
});
