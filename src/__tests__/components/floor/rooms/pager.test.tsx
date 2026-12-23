/** The list's pager: a typed page is a draft until it is committed, and never leaves the list. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Pager } from '@/components/floor/rooms/punchcard/Paging';

afterEach(cleanup);
const field = () => screen.getByLabelText('Page number') as HTMLInputElement;
const commit = (v: string) => { fireEvent.change(field(), { target: { value: v } }); fireEvent.submit(field().form as HTMLFormElement); };

describe('the pager', () => {
  it('visits page 12 once, not page 1 on the way', () => {
    const go = vi.fn();
    render(<Pager page={0} pages={40} onPage={go} />);
    fireEvent.change(field(), { target: { value: '1' } });
    fireEvent.change(field(), { target: { value: '12' } });
    expect(go).not.toHaveBeenCalled();
    fireEvent.submit(field().form as HTMLFormElement);
    expect(go.mock.calls).toEqual([[11]]);
  });

  it('a page past the end is the last one; nothing, zero and letters go nowhere', () => {
    const go = vi.fn();
    render(<Pager page={3} pages={40} onPage={go} />);
    commit('999');
    expect(go.mock.calls).toEqual([[39]]);
    for (const v of ['', '0', 'abc']) commit(v);
    expect(go).toHaveBeenCalledTimes(1);
    expect(field().value).toBe('4');
  });

  it('stops at both ends, and one page needs no pager', () => {
    const { rerender, container } = render(<Pager page={0} pages={2} onPage={vi.fn()} />);
    const off = () => ['Previous page', 'Next page'].map((n) => (screen.getByRole('button', { name: n }) as HTMLButtonElement).disabled);
    expect(off()).toEqual([true, false]);
    rerender(<Pager page={1} pages={2} onPage={vi.fn()} />);
    expect(off()).toEqual([false, true]);
    rerender(<Pager page={0} pages={1} onPage={vi.fn()} />);
    expect(container.innerHTML).toBe('');
  });
});
