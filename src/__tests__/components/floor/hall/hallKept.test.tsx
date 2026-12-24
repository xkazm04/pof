/** Ending a question with everything marked keep: what is counted and said, the keys, and what is sent. */
import { useState } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import HallApp, { type HallAppProps } from '@/components/floor/hall/HallApp';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { hallMemory } from '@/components/floor/hall/hallMemory';
import { buildDocket, type Entry } from '@/components/floor/hall/docket';
import { finishable, keptNames } from '@/components/floor/hall/finish';
import { finalPlan, modesOf, newDraft } from '@/components/floor/hall/reply';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorHall } from '@/lib/floor/types';

const G = 'castra-clausa';
const posts: Record<string, unknown>[] = [];
beforeAll(() => { Element.prototype.scrollIntoView = Element.prototype.scrollIntoView ?? (() => {}); });
beforeEach(() => {
  posts.length = 0;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') posts.push(JSON.parse(String(init.body)) as Record<string, unknown>);
    return new Response(JSON.stringify({ success: true, data: url.endsWith('/gate') ? { token: 't' } : { inboxId: 'ib-1' } }), { status: 200 });
  }));
});
afterEach(() => { cleanup(); hallMemory.forget(); vi.unstubAllGlobals(); });

/** An open question of the sample with one round of at least three options. */
function sample(edit: (e: FloorHall['explorations'][number]) => void = () => {}) {
  const hall = structuredClone(floorFixture(G).hall);
  const ex = hall.explorations.find((x) => x.state === 'exploring' && x.rounds.at(-1)!.variants.length > 2);
  if (!ex) throw new Error('fixture round missing');
  for (const r of ex.rounds) for (const v of r.variants) { v.verdict = 'none'; v.picked = false; }
  edit(ex);
  // An answered question is read behind no newer draft.
  if (ex.state === 'picked') hall.decisions.find((d) => d.id === ex.decisionId)!.settled = true;
  const e = buildDocket(hall, floorFixture(G).l0).byId.get(ex.decisionId) as Entry;
  return { hall, ex, e };
}

it('counts the recorded marks of every round with the unsent ones, and names what it will send', () => {
  const { e } = sample((ex) => {
    ex.rounds[0].variants[0].verdict = 'keep';
    ex.rounds.push({ ...structuredClone(ex.rounds[0]), id: 'r-2', n: 2, variants: ex.rounds[0].variants.map((v, i) => ({ ...v, id: `${v.id}-2`, verdict: i === 2 ? 'keep' as const : 'none' as const })) });
  });
  const [a1, b1] = e.variants;
  const q = { ...newDraft(e), marks: { [b1.id]: 'keep' as const }, mode: 'kept' as const };
  expect(modesOf(e, q).map(([, n]) => n)).toContain('Finish with 3 kept');
  const p = finalPlan(e, q);
  expect(p.label).toBe('Finish with 3 kept');
  expect(p.says).toContain('with the 3 you kept: round 1 A, B; round 2 C. The agent is told all of them.');
  expect(p.write).toMatchObject({ door: 'studio/submit', body: { finish: 'kept', verdicts: [{ variantId: b1.id, verdict: 'keep' }] } });

  // Until it is chosen, Enter still only saves, and says how to end.
  const saving = finalPlan(e, { ...q, mode: 'pick' });
  expect(saving.label).toBe('Save feedback');
  expect(saving.says).toContain('Nothing is picked');
  expect(saving.says).toContain('Finish with 3 kept (F)');

  // A chosen option, one kept, or a dropped mark: no finishing.
  expect(finishable(e, { ...q, pick: a1.id })).toBe(false);
  // One recorded keep taken back leaves one.
  const one = { ...q, marks: { [e.variants.at(-1)!.id]: 'none' as const } };
  expect(finishable(e, one)).toBe(false);
  const left = finalPlan(e, { ...one, mode: 'kept' });
  // Taking the mark back is still feedback to save; nothing offers to finish.
  expect([left.label, left.says.includes('Finish with')]).toEqual(['Save feedback', false]);
});

it('an answered question takes another set, not the same one, and one pick replaces the set', () => {
  const { e } = sample((ex) => {
    const [a, b, c] = ex.rounds[0].variants;
    Object.assign(ex, { state: 'picked', pickedVariantId: a.id, pickedVariantIds: [a.id, b.id] });
    for (const v of [a, b]) Object.assign(v, { picked: true, verdict: 'keep' });
    c.verdict = 'none';
  });
  const [, , c] = e.variants;
  const q = newDraft(e);
  expect(finishable(e, q)).toBe(false);
  const more = { ...q, marks: { [c.id]: 'keep' as const }, mode: 'kept' as const };
  expect(finalPlan(e, more).says).toContain('replaces the recorded answer');
  const only = finalPlan(e, { ...q, pick: c.id });
  expect(only.label).toBe(`Pick only ${c.ref}`);
  expect(only.says).toContain('replaces the 2 you kept');
  expect(keptNames(e, e.variants.slice(0, 2))).toBe('A and B');
});

const key = (k: string) => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); });
const says = (c: HTMLElement) => c.querySelector('[data-testid="hall-says"]')?.textContent ?? '';

function Host(p: Pick<HallAppProps, 'source' | 'item'>) {
  const [item, setItem] = useState(p.item);
  return <HallApp source={p.source} gameId={G} item={item} onSelect={(i) => setItem(i ?? undefined)} onExit={vi.fn()} onOpen={vi.fn()} />;
}

it('keep, keep, F and Enter end the question; no key fires while typing', async () => {
  const { hall, ex, e } = sample();
  const source: FloorSource = { ...fixtureSource, hall: async () => ({ ok: true, data: hall }) };
  const { container: c } = render(<Host source={source} item={{ kind: 'decision', id: ex.decisionId }} />);
  await waitFor(() => expect(c.querySelector('[data-role="hall-question"]')).not.toBeNull());
  await act(async () => {});

  key('y');
  expect(c.textContent).toContain('Choose an option (1-9) first');
  key('1'); key('y'); key('2'); key('x'); key('3'); key('y');
  expect(c.querySelector('[data-testid="hall-finish"]')?.textContent).toBe('Finish with 2 kept');
  // A press on a tile says the same as the key.
  const second = c.querySelector(`[data-option="${e.variants[1].id}"] [aria-label="Keep ${e.variants[1].ref}"]`) as HTMLElement;
  expect(second).not.toBeNull();

  const note = c.querySelector('[data-role="hall-reply-bar"] textarea') as HTMLTextAreaElement;
  note.focus();
  act(() => { fireEvent.keyDown(note, { key: 'x' }); fireEvent.keyDown(note, { key: 'f' }); });
  expect(c.querySelector('[data-testid="hall-confirm"]')?.textContent).toContain('Save feedback');
  note.blur();

  key('f');
  expect(says(c)).toContain('with the 2 you kept: A and C. The agent is told all of them.');
  key('Enter');
  await waitFor(() => expect(posts).toHaveLength(1));
  expect(posts[0]).toMatchObject({ finish: 'kept', explorationId: ex.id });
  expect(posts[0].pickVariantId).toBeUndefined();
  expect(posts[0].verdicts).toEqual(expect.arrayContaining([
    { variantId: e.variants[0].id, verdict: 'keep' }, { variantId: e.variants[1].id, verdict: 'drop' }, { variantId: e.variants[2].id, verdict: 'keep' },
  ]));
  // It decided the question: it leaves the queue like a pick.
  await waitFor(() => expect(hallMemory.of(G).log[0]).toMatchObject({ status: 'recorded', decides: true }));
  expect(hallMemory.of(G).log[0].stays).toBeFalsy();
});
