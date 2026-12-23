/** Keep and Drop show what is recorded, and pressing the pressed one takes it back. */
import { useEffect, useState } from 'react';
import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Marks } from '@/components/floor/hall/parts';
import { buildDocket, type Entry, type Variant } from '@/components/floor/hall/docket';
import { finalPlan, newDraft, type Draft } from '@/components/floor/hall/reply';
import { floorFixture } from '@/lib/floor/fixtures';

afterEach(cleanup);

const x = floorFixture('castra-clausa');
const entry = (): Entry => {
  const e = structuredClone(buildDocket(x.hall, x.l0).entries.find((y) => y.exploration && y.variants.length > 1));
  if (!e) throw new Error('fixture round missing');
  return e;
};
const seen: Draft[] = [];
function Host({ e, v }: { e: Entry; v: Variant }) {
  const [q, setQ] = useState(() => newDraft(e));
  useEffect(() => { seen.push(q); }, [q]);
  return <Marks v={v} q={q} update={(p) => setQ((was) => ({ ...was, ...p }))} edit={() => {}} />;
}
const last = (): Draft => seen[seen.length - 1];
const pressed = (name: RegExp) => screen.getByRole('button', { name }).getAttribute('aria-pressed');
const sent = (e: Entry) => { const w = finalPlan(e, last()).write; return w?.door === 'studio/submit' ? w.body.verdicts : undefined; };

it('a recorded Keep shows pressed, is taken back by a press, and pressing again leaves nothing to send', () => {
  const e = entry(), v = e.variants[0];
  v.verdict = 'keep';
  render(<Host e={e} v={v} />);
  expect([pressed(/^Keep/), pressed(/^Drop/)]).toEqual(['true', 'false']);
  fireEvent.click(screen.getByRole('button', { name: /^Keep/ }));
  expect(pressed(/^Keep/)).toBe('false');
  expect(sent(e)).toEqual([{ variantId: v.id, verdict: 'none' }]);
  fireEvent.click(screen.getByRole('button', { name: /^Keep/ }));
  expect(pressed(/^Keep/)).toBe('true');
  expect(last().marks).toEqual({});
  fireEvent.click(screen.getByRole('button', { name: /^Drop/ }));
  expect(sent(e)).toEqual([{ variantId: v.id, verdict: 'drop' }]);
});
