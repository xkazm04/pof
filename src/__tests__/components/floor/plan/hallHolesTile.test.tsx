// @vitest-environment jsdom
/** The plan's Hall tile does not say nothing needs the owner while story holes wait, and the count stays the queue's. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { HallCell } from '@/components/floor/plan/HallCell';
import { hallSpec, waitingWords } from '@/components/floor/plan/hallFit';
import { approxMeasure } from '@/components/floor/plan/text';
import { needsYou } from '@/components/floor/shell/needsYou';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorHall } from '@/lib/floor/types';

afterEach(cleanup);

const fx = floorFixture('rtai');
const hall: FloorHall = { ...fx.hall, decisions: [], explorations: [], voice: [], operations: [] };
const spec = (W: number, H: number) => hallSpec({ W, H, hall: fx.l0.hall, asOf: fx.l0.asOf, demo: false, waiting: { count: 0, holes: 3 }, asks: [], held: 0, m: approxMeasure });

describe('holes and an empty queue', () => {
  it('are carried with the count, which does not change', () => {
    expect(needsYou({ ...hall, holes: { waiting: 3, withAgent: 1 } }, fx.l0)).toEqual({ count: 0, holes: 3 });
    expect(needsYou({ ...hall, holes: { waiting: 0, withAgent: 2 } }, fx.l0)).toEqual({ count: 0 });
  });

  it('are named instead of "Nothing needs you now"; a queue with items keeps its own words', () => {
    expect(waitingWords({ count: 0, holes: 3 }, [])).toMatchObject({ n: 0, first: '3 story holes need you', item: undefined });
    expect(waitingWords({ count: 0, holes: 1 }, []).first).toBe('1 story hole needs you');
    expect(waitingWords({ count: 0 }, []).first).toBe('Nothing needs you now');
    expect(waitingWords({ count: 2, holes: 3, top: { kind: 'decision', id: 'd', name: 'Camera' } }, []).first).toBe('Camera');
  });

  it('are not known where lore can not be read, and the tile says that', () => {
    expect(needsYou({ ...hall, loreUnread: true }, fx.l0)).toEqual({ count: 0, loreUnread: true });
    expect(waitingWords({ count: 0, loreUnread: true }, [])).toMatchObject({ n: 0, first: 'The lore could not be read' });
  });

  it('are shortened to fit the tile, never back to nothing', () => {
    expect(spec(320, 260).top.first.join(' ')).toBe('3 story holes need you');
    const narrow = spec(150, 150).top.first.join(' ');
    expect(narrow).toContain('holes');
    expect(narrow).not.toContain('\u2026');
  });

  it('a click on them opens the Hall', () => {
    const onOpen = vi.fn(), onOpenItem = vi.fn();
    render(<HallCell cell={{ x: 0, y: 0, w: 1, h: 1 }} hall={fx.l0.hall} asOf={fx.l0.asOf} demo={false} waiting={{ count: 0, holes: 3 }} art={() => ({ src: '', real: false })}
      focusFig="waiting" ping={false} onOpen={onOpen} onOpenItem={onOpenItem} onFocusFig={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'The hall: 0 in your queue. 3 story holes need you. Opens the hall.' }));
    expect(onOpen).toHaveBeenCalledWith('waiting');
    expect(onOpenItem).not.toHaveBeenCalled();
  });
});
