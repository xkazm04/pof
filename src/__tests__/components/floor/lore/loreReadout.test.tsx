/** The line under the story strips says where the writing stops, in counts that agree with their nouns. */
import { afterEach, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import type { Lore } from '@pof-std/contracts';
import { LoreHead } from '@/components/floor/lore/LoreGrid';
import { LoreMast } from '@/components/floor/lore/LoreMast';
import { createHot } from '@/components/floor/lore/hot';
import { buildBoard } from '@/components/floor/lore/model';
import { floorFixture } from '@/lib/floor/fixtures';

afterEach(cleanup);
const none: ReadonlySet<number> = new Set();
const written = (left: number): Lore => {
  const L = structuredClone(floorFixture('rtai').lore as Lore);
  const order = [...L.timeline].sort((a, b) => a.order - b.order);
  order.forEach((t, i) => { t.state = i < order.length - left ? 'written' : 'outlined'; });
  return L;
};
const line = (L: Lore) => render(<LoreHead b={buildBoard(L)} m={{ csel: none, lit: none, rel: none, found: none, tab: -1, actOn: null, cap: -1 }} hot={createHot()} />).container.querySelector('[data-role="lore-readout"]')?.textContent ?? '';

it('a story written to its end says so', () => {
  expect(line(written(0))).toMatch(/^The writing reaches the last event, #\d+ /);
  expect(line(written(0))).not.toMatch(/\b0\b/);
});

it('one event left is one event', () => {
  expect(line(written(1))).toContain('Of the 1 event after it, 1 is only outlined.');
});

it('the mast counts one document as one document', () => {
  const L = written(0);
  L.sources = L.sources.slice(0, 1);
  L.counts.characters.total = 1;
  const { container } = render(<LoreMast b={buildBoard(L)} heroSrc="" onJump={() => {}} onMissing={() => {}} onSources={() => {}} />);
  expect(container.textContent).toContain('Read from 1 document');
  expect(container.textContent).not.toMatch(/\b1 (documents|characters)\b/);
});
