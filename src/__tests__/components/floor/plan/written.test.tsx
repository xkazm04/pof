/** What agents wrote is one closed part of the changes window, and new lines put the quiet line on the plan. */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { ChangesList } from '@/components/floor/plan/changes/ChangesList';
import { WRITTEN_KEY, type Written } from '@/components/floor/plan/changes/written';
import type { Seen } from '@/components/floor/plan/seen';

afterEach(() => { cleanup(); window.localStorage.clear(); });

const QUIET: Seen = { changes: new Map(), list: [], since: '2026-12-22', notice: false, dismiss: () => {}, markAll: () => {}, undo: null };
const written = (newest: number, more = 0): Written => ({ newest, more, lines: [{ at: '2026-12-23T08:00:00.000Z', who: 'Claude Code', what: 'Lore set', times: 2 }] });
const list = (w: Written, seen: Seen = QUIET) => <ChangesList seen={seen} game="g" written={w} onOpen={() => {}} />;
const part = (c: HTMLElement) => c.querySelector('dialog details') as HTMLDetailsElement | null;

describe('written by agents', () => {
  it('a first visit marks nothing; a later line puts the quiet line there until the window was opened', () => {
    const view = render(list(written(4)));
    expect(view.container.textContent).toBe('');
    view.rerender(list(written(9)));
    fireEvent.click(view.container.querySelector('button')!);
    expect(part(view.container)?.open).toBe(false);
    expect(part(view.container)?.textContent).toContain('Lore set (2 times, last time shown)');
    expect(part(view.container)?.textContent).toContain('Claude Code, 23 Dec 2026');
    expect(view.container.querySelector('dialog')?.textContent).not.toContain('Mark all as seen');
    expect(window.localStorage.getItem(`${WRITTEN_KEY}g`)).toBe('9');
    fireEvent.click([...view.container.querySelectorAll('dialog button')].find((b) => b.textContent === 'Close')!);
    expect(view.container.textContent).toBe('');
  });
  it('sits under the rooms that changed and says how many lines are not shown', () => {
    const rooms: Seen = { ...QUIET, list: [{ id: 'crates', label: 'Crates', tone: 'new', lines: [{ tone: 'new', text: '3 more crates' }] }] };
    const { container } = render(list(written(4, 12), rooms));
    fireEvent.click(container.querySelector('button')!);
    expect(part(container)?.querySelector('summary')?.textContent).toBe('Written by agents (13)');
    expect(part(container)?.textContent).toContain('12 older lines are not shown.');
  });
});
