/** The decision page keeps each exploration's rounds together, and never shows a replaced pick as the answer. */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { OptionRounds, PickedPicture } from '@/components/floor/l2/dimension/sections';
import type { DimensionItem } from '@/lib/floor/model/l2/dimension';
import type { DeskContext } from '@/components/floor/l2/L2Page';

afterEach(cleanup);
const option = (label: string, extra = {}) => ({ label, summary: `Summary ${label}`, picked: false, recommended: false, kept: false, ...extra });

describe('the options of a decision asked about twice', () => {
  const item = {
    rounds: [
      { n: 1, at: '2026-12-01', exploration: { id: 'ex-1', question: 'First question' }, options: [option('A', { pickedEarlier: true, image: '/a.png' })] },
      { n: 1, at: '2026-12-09', exploration: { id: 'ex-2', question: 'Second question' }, options: [option('B')] },
    ],
  } as unknown as DimensionItem;

  it('shows each under its own question, the newest first', () => {
    render(<><OptionRounds item={item} ctx={{} as DeskContext} /><PickedPicture item={item} ctx={{} as DeskContext} /></>);
    const text = document.body.textContent ?? '';
    expect(text.indexOf('Second question')).toBeLessThan(text.indexOf('First question'));
    expect(screen.getByText('Picked earlier')).toBeTruthy();
    expect(screen.queryByText('Picked')).toBeNull();
    expect(screen.queryByText(/the one picked/)).toBeNull();
  });
});

describe('a decision ended with several options kept, over two rounds', () => {
  const item = {
    rounds: [1, 2].map((n) => ({ n, at: `2026-12-0${n}`, exploration: { id: 'ex-1', question: 'Which?' }, options: [option('A', { picked: true, image: `/a${n}.png` }), option('B')] })),
  } as unknown as DimensionItem;

  it('opens both rounds, marks each kept option and shows its picture', () => {
    render(<><OptionRounds item={item} ctx={{} as DeskContext} /><PickedPicture item={item} ctx={{} as DeskContext} /></>);
    expect(screen.getAllByText('Picked')).toHaveLength(2);
    expect(screen.getAllByText(/one of the 2 kept/).map((e) => e.textContent?.split(',')[0])).toEqual(['Round 1', 'Round 2']);
    expect(document.querySelector('details')).toBeNull();
  });
});
