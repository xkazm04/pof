/**
 * The Decision Studio board (`src/components/decide/Gallery.tsx`): a round of five or more variants is laid out as a
 * board of compact cards; keys 1-8 pick A-H there (1-4 elsewhere); Focus flips through every variant of the round.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { useState } from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import type { Exploration, Round, Variant } from '@/lib/decision-studio/types';
import { Gallery } from '@/components/decide/Gallery';
import { emptyDraft, type Draft } from '@/components/decide/draft';

afterEach(() => { cleanup(); });

const LETTERS = 'ABCDEFGHIJ';
const variant = (i: number, over: Partial<Variant> = {}): Variant => ({
  id: `v${LETTERS[i]}`, roundId: 'r1', label: LETTERS[i], kind: 'text', summary: `Answer ${LETTERS[i]}`, verdict: 'none', ...over,
});
const roundOf = (n: number, over: (i: number) => Partial<Variant> = () => ({})): Round => ({
  id: 'r1', explorationId: 'x1', n: 1, direction: 'Show me references', by: 'council', blind: false, createdAt: '2026-12-18T00:00:00Z',
  variants: Array.from({ length: n }, (_, i) => variant(i, over(i))),
});
const explorationOf = (r: Round): Exploration => ({
  id: 'x1', gameId: 'castra-clausa', dimension: 'vision.references', question: 'Which references?', state: 'exploring',
  createdAt: '2026-12-18T00:00:00Z', updatedAt: '2026-12-18T00:00:00Z', rounds: [r],
});

/** The Gallery with its draft held in state, as ExplorationView holds it. */
function Harness({ round }: { round: Round }) {
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  return <Gallery gameId="castra-clausa" exploration={explorationOf(round)} round={round} draft={draft} onDraft={setDraft} />;
}

const picked = (c: HTMLElement) => [...c.querySelectorAll('[data-action="pick"]')].findIndex((b) => b.getAttribute('aria-pressed') === 'true');
const dialogTitle = () => document.querySelector('[role="dialog"] h2')?.textContent;

describe('the board', () => {
  it('switches on at five variants; four keep the plain gallery', () => {
    const four = render(<Harness round={roundOf(4)} />);
    expect(four.container.querySelector('.dc-tiles')?.hasAttribute('data-board')).toBe(false);
    cleanup();
    const five = render(<Harness round={roundOf(5)} />);
    expect(five.container.querySelector('.dc-tiles')?.getAttribute('data-board')).toBe('true');
    expect(five.container.querySelector('.dc-gallery')?.getAttribute('data-board')).toBe('true');
  });

  it('keys 5-8 pick E-H on a board, and the Pick buttons show those keys', () => {
    const { container } = render(<Harness round={roundOf(8)} />);
    for (const [key, i] of [['5', 4], ['6', 5], ['7', 6], ['8', 7], ['1', 0]] as const) {
      fireEvent.keyDown(document.body, { key });
      expect(picked(container)).toBe(i);
    }
    expect([...container.querySelectorAll('[data-action="pick"]')].map((b) => b.getAttribute('aria-keyshortcuts'))).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
  });

  it('keys past four do nothing outside a board; on a board 1-9 pick and the tenth option has no key', () => {
    const four = render(<Harness round={roundOf(4)} />);
    fireEvent.keyDown(document.body, { key: '5' });
    expect(picked(four.container)).toBe(-1);
    cleanup();
    const ten = render(<Harness round={roundOf(10)} />);
    fireEvent.keyDown(document.body, { key: '9' });
    expect(picked(ten.container)).toBe(8);
    expect(ten.container.querySelector('[data-variant="vJ"] [data-action="pick"]')?.hasAttribute('aria-keyshortcuts')).toBe(false);
  });

  it('a board card is compact: an image card hides its bullets, a text-only card keeps the first two; Focus has them all', () => {
    const body = 'First point\nSecond point\nThird point';
    const images = render(<Harness round={roundOf(6, (i) => ({ body, files: [`${LETTERS[i]}/look.png`] }))} />);
    expect(images.container.querySelectorAll('.dc-option-body').length).toBe(0);
    expect(images.container.querySelectorAll('.dc-option-image img').length).toBe(6);
    cleanup();
    const text = render(<Harness round={roundOf(6, () => ({ body }))} />);
    const first = text.container.querySelector('[data-variant="vA"] .dc-option-body') as HTMLElement;
    expect([...first.querySelectorAll('li')].map((li) => li.textContent)).toEqual(['First point', 'Second point']);
    fireEvent.click(text.container.querySelector('[data-variant="vA"] [data-action="focus"]') as HTMLElement);
    expect(document.querySelectorAll('[role="dialog"] .dc-focus-bullets li').length).toBe(3);
  });

  it('Focus flips through every variant with Previous / Next and the arrow keys, and picks inside', () => {
    const { container } = render(<Harness round={roundOf(8)} />);
    fireEvent.click(container.querySelector('[data-variant="vA"] [data-action="focus"]') as HTMLElement);
    expect(dialogTitle()).toBe('Variant A');
    const nav = (a: string) => document.querySelector(`[role="dialog"] [data-action="${a}"]`) as HTMLButtonElement;
    expect(nav('prev').disabled).toBe(true);
    expect(document.querySelector('.dc-focus-pos')?.textContent).toBe('A, 1 of 8');
    fireEvent.click(nav('next'));
    expect(dialogTitle()).toBe('Variant B');
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(dialogTitle()).toBe('Variant C');
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' });
    expect(dialogTitle()).toBe('Variant B');
    // the arrow keys leave the note field alone
    fireEvent.keyDown(document.querySelector('[role="dialog"] input') as HTMLElement, { key: 'ArrowRight' });
    expect(dialogTitle()).toBe('Variant B');
    fireEvent.click(document.querySelector('[role="dialog"] [data-action="pick"]') as HTMLElement);
    expect(picked(container)).toBe(1);
    for (let i = 0; i < 8; i++) fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(dialogTitle()).toBe('Variant H');
    expect(nav('next').disabled).toBe(true);
  });
});
