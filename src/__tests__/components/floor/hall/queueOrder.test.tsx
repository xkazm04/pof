/** The order of what waits in the Hall: one press before writing, what holds others up first, and nothing with no answer to give. */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorHall, HallDecision } from '@/lib/floor/types';
import { buildDocket, queueOf } from '@/components/floor/hall/docket';
import { DecisionMatter } from '@/components/floor/hall/DecisionMatter';
import { finalPlan, newDraft } from '@/components/floor/hall/reply';
import { DEFAULT_VIEW, railOf } from '@/components/floor/hall/queue';
import type { MatterProps } from '@/components/floor/hall/parts';

afterEach(cleanup);
const castra = floorFixture('castra-clausa');
const NONE = new Set<string>();

/** Castra's Hall with these decisions only, as the reader sends them: ids with the game, subjects without. */
function hallOf(rows: [string, Partial<HallDecision>][]): FloorHall {
  const first = castra.hall.decisions[0];
  return {
    ...castra.hall, explorations: [], voice: [], operations: [],
    decisions: rows.map(([dimension, over]) => ({
      ...first, id: `castra-clausa:${dimension}`, dimension, label: dimension, state: 'open', settled: false, proposal: undefined, answer: undefined, reason: undefined,
      dependsOn: [], blockedBy: [], unblocks: [], explorationIds: [], history: [], ...over,
    }) as HallDecision),
  };
}
const draft = { state: 'proposed', proposal: 'A draft' } as const;
const docket = (rows: [string, Partial<HallDecision>][]) => buildDocket(hallOf(rows), null);
const names = (rows: [string, Partial<HallDecision>][]) => queueOf(docket(rows), NONE).map((e) => e.name);

describe('the order of what waits', () => {
  it('a draft to confirm comes before a question to write, and what depends on another decision comes last', () => {
    const rows: [string, Partial<HallDecision>][] = [
      ['play.session', {}], ['story.canon', { dependsOn: ['story.cast'], blockedBy: ['story.cast'] }], ['story.cast', draft],
    ];
    expect(names(rows)).toEqual(['story.cast', 'play.session', 'story.canon']);
    // The rail draws its groups in the same order: a question that depends on another does not pull its group up.
    expect(railOf(docket(rows), DEFAULT_VIEW, NONE).groups.map((g) => g.label)).toEqual(['Drafts to confirm', 'Open question', 'Depends on a decision']);
  });

  it('in a group, the decision that holds up the most others comes first and says how many', () => {
    const rows: [string, Partial<HallDecision>][] = [
      ['play.genre', draft], ['tech.engine', draft],
      ['tech.repo', { blockedBy: ['tech.engine'] }], ['tech.build', { blockedBy: ['tech.repo'] }],
      ['ship.team', { state: 'confirmed', settled: true, answer: 'Two', blockedBy: ['tech.engine'] }],
    ];
    expect(names(rows)).toEqual(['tech.engine', 'play.genre', 'tech.repo', 'tech.build']);
    const d = docket(rows);
    expect(d.byId.get('castra-clausa:tech.engine')).toMatchObject({ holds: 2, sub: expect.stringMatching(/^Holds up 2 · /) });
    expect(d.byId.get('castra-clausa:play.genre')?.holds).toBeUndefined();
  });

  it('decisions that name each other in a circle are counted once and end', () => {
    const d = docket([['a.one', { blockedBy: ['a.two'] }], ['a.two', { blockedBy: ['a.one'] }]]);
    expect(d.entries.map((e) => e.holds)).toEqual([1, 1]);
  });

  it('the question the agent asks now is no draft to confirm', () => {
    const d = docket([['play.genre', draft], ['vision.goal', { state: 'asked' }]]);
    expect(queueOf(d, NONE).map((e) => [e.name, e.bucket])).toEqual([['vision.goal', 'Asked now'], ['play.genre', 'Drafts to confirm']]);
  });
});

describe('an answered decision an open problem stops', () => {
  const rows: [string, Partial<HallDecision>][] = [['ship.team', { state: 'blocked', stateLabel: 'Blocked', answer: 'One person' }]];

  it('does not wait for the owner, who has nothing to confirm there', () => {
    const e = docket(rows).entries[0];
    expect(e).toMatchObject({ waiting: false, bucket: 'With the agent' });
    expect(finalPlan(e, newDraft(e))).toMatchObject({ write: null, says: expect.stringMatching(/answered, and an open problem stops it/) });
  });

  it('waits again once the agent drafts something new', () => {
    const e = docket([['ship.team', { ...rows[0][1], proposal: 'Two people' }]]).entries[0];
    expect(e).toMatchObject({ waiting: true, bucket: 'Drafts to confirm' });
  });
});

describe('an answered decision the agent asks about again', () => {
  const rows: [string, Partial<HallDecision>][] = [['ship.team', { state: 'asked', stateLabel: 'Asked', answer: 'One person' }], ['play.genre', draft]];

  it('waits for the owner, first of all, and takes new words', () => {
    const d = docket(rows), e = d.byId.get('castra-clausa:ship.team')!;
    expect(queueOf(d, NONE).map((x) => [x.name, x.bucket])).toEqual([['ship.team', 'Asked now'], ['play.genre', 'Drafts to confirm']]);
    expect(finalPlan(e, newDraft(e))).toMatchObject({ write: null, says: expect.stringMatching(/asks about ship\.team again\. Write your answer/) });
    expect(finalPlan(e, { ...newDraft(e), note: 'Two people' }).write).toMatchObject({ body: { kind: 'answer', dimension: 'ship.team', value: 'Two people' } });
    expect(finalPlan(e, { ...newDraft(e), mode: 'pick' }).says).not.toMatch(/problem/);
  });
});

it('a decision that depends on another names it, with a way to it', () => {
  const d = docket([['vision.pitch', { ...draft, label: 'Pitch', unblocks: ['play.loop'] }], ['play.loop', { ...draft, label: 'Core loop', dependsOn: ['vision.pitch'], blockedBy: ['vision.pitch'] }]]);
  const jumps: string[] = [];
  const page = (id: string) => {
    const e = d.byId.get(id)!;
    const props = { e, d, q: newDraft(e), art: (k: string) => k, jump: (to: string) => jumps.push(to), update: () => {}, record: () => {} } as unknown as MatterProps;
    return render(<DecisionMatter {...props} />).container;
  };
  const link = (c: HTMLElement, name: string) => [...c.querySelectorAll('button')].find((b) => b.textContent?.startsWith(name));
  const loop = page('castra-clausa:play.loop');
  expect(loop.textContent).toContain('Depends on');
  link(loop, 'Pitch')!.click();
  expect(jumps).toEqual(['castra-clausa:vision.pitch']);
  const pitch = page('castra-clausa:vision.pitch');
  expect(pitch.textContent).toContain('Unblocks');
  expect(link(pitch, 'Core loop')).toBeTruthy();
});
