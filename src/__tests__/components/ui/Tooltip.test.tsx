// @vitest-environment jsdom
/**
 * The shared Tooltip leaves the page's layout alone (no box around the trigger, the bubble outside the scrolling
 * column) and opens by mouse, by keyboard and by tap.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Tooltip } from '@/components/ui/Tooltip';
import { tooltipPosition } from '@/components/ui/tooltipPosition';

afterEach(cleanup);

const tip = () => screen.queryByRole('tooltip');
const btn = () => screen.getByRole('button', { name: 'Walk' });
/** Real focus: the browser marks it, as it does for a keyboard. A bare focus event is unmarked, as after a mouse click. */
const focus = () => act(() => btn().focus());

describe('Tooltip: layout', () => {
  it('adds no box around the trigger', () => {
    const { container } = render(<Tooltip content="Walks the graph"><button type="button">Walk</button></Tooltip>);
    expect(btn().parentElement).toBe(container);
  });

  it('puts the bubble outside a scrolling column', () => {
    render(<div data-testid="column" style={{ overflow: 'auto' }}><Tooltip content="Walks the graph"><button type="button">Walk</button></Tooltip></div>);
    focus();
    expect(tip()?.textContent).toBe('Walks the graph');
    expect(screen.getByTestId('column').contains(tip())).toBe(false);
  });

  it('stays inside an open dialog, which would cover anything outside it', () => {
    render(<dialog open data-testid="dlg"><p><Tooltip content="Walks the graph"><button type="button">Walk</button></Tooltip></p></dialog>);
    focus();
    expect(tip()?.parentElement).toBe(screen.getByTestId('dlg'));
  });

  it('stays inside a Floor Plan theme, whose colours stop at its root', () => {
    render(<div data-floor-theme="universal" data-testid="floor"><p><Tooltip content="Walks the graph"><button type="button">Walk</button></Tooltip></p></div>);
    focus();
    expect(tip()?.parentElement).toBe(screen.getByTestId('floor'));
  });
});

describe('Tooltip: opening and closing', () => {
  it('stays quiet on focus the browser does not mark, as when a dialog focuses its first button', () => {
    render(<Tooltip content="Walks the graph"><button type="button">Walk</button></Tooltip>);
    fireEvent.focus(btn());
    expect(tip()).toBeNull();
  });

  it('shows no empty bubble when there is nothing to say', () => {
    render(<Tooltip content={undefined}><button type="button">Walk</button></Tooltip>);
    fireEvent.pointerEnter(btn(), { pointerType: 'mouse' });
    expect(tip()).toBeNull();
    expect(btn().hasAttribute('aria-describedby')).toBe(false);
  });

  it('opens on hover and closes when the mouse leaves', () => {
    render(<Tooltip content="Walks the graph"><button type="button">Walk</button></Tooltip>);
    fireEvent.pointerEnter(btn(), { pointerType: 'mouse' });
    expect(tip()).not.toBeNull();
    fireEvent.pointerLeave(btn(), { pointerType: 'mouse' });
    expect(tip()).toBeNull();
  });

  it('opens on a tap, stays when the finger lifts, and closes on a tap elsewhere', () => {
    render(<Tooltip content="Walks the graph"><button type="button">Walk</button></Tooltip>);
    const touch = { pointerType: 'touch' };
    fireEvent.pointerEnter(btn(), touch); fireEvent.pointerDown(btn(), touch); fireEvent.pointerUp(btn(), touch); fireEvent.pointerLeave(btn(), touch);
    expect(tip()).not.toBeNull();
    fireEvent.pointerDown(document.body, touch);
    expect(tip()).toBeNull();
  });

  it('a finger that starts a scroll on the trigger opens nothing', () => {
    render(<Tooltip content="Walks the graph"><button type="button">Walk</button></Tooltip>);
    const touch = { pointerType: 'touch' };
    fireEvent.pointerEnter(btn(), touch); fireEvent.pointerDown(btn(), touch); fireEvent.pointerCancel(btn(), touch); fireEvent.pointerLeave(btn(), touch);
    expect(tip()).toBeNull();
  });

  it('Escape closes it even when the trigger keeps its keys to itself', () => {
    render(<Tooltip content="Walks the graph"><button type="button" onKeyDown={(e) => e.stopPropagation()}>Walk</button></Tooltip>);
    focus();
    fireEvent.keyDown(btn(), { key: 'Escape' });
    expect(tip()).toBeNull();
  });

  it('describes the trigger while open, beside a description it already had', () => {
    render(<Tooltip content="Walks the graph"><button type="button" aria-describedby="own">Walk</button></Tooltip>);
    expect(btn().getAttribute('aria-describedby')).toBe('own');
    focus();
    expect(btn().getAttribute('aria-describedby')).toBe(`own ${tip()?.id}`);
    fireEvent.blur(btn());
    expect(btn().getAttribute('aria-describedby')).toBe('own');
  });

  it('gives a disabled control its pointer back, so the reason it is off can be read', () => {
    render(<Tooltip content="No graph yet"><button type="button" disabled style={{ color: 'inherit' }}>Walk</button></Tooltip>);
    expect(btn().style.pointerEvents).toBe('auto');
    expect(btn().style.color).toBe('inherit');
    fireEvent.pointerEnter(btn(), { pointerType: 'mouse' });
    expect(tip()?.textContent).toBe('No graph yet');
  });

  it("keeps the trigger's own handlers", () => {
    const onFocus = vi.fn(), onBlur = vi.fn(), onPointerEnter = vi.fn(), onPointerLeave = vi.fn(), onPointerUp = vi.fn();
    render(<Tooltip content="Walks the graph"><button type="button" {...{ onFocus, onBlur, onPointerEnter, onPointerLeave, onPointerUp }}>Walk</button></Tooltip>);
    fireEvent.focus(btn()); fireEvent.blur(btn()); fireEvent.pointerEnter(btn()); fireEvent.pointerUp(btn()); fireEvent.pointerLeave(btn());
    for (const f of [onFocus, onBlur, onPointerEnter, onPointerLeave, onPointerUp]) expect(f).toHaveBeenCalledTimes(1);
  });
});

describe('tooltipPosition', () => {
  const view = { width: 400, height: 300 }, bubble = { width: 100, height: 20 };
  it.each([
    ['above, centred', { left: 150, top: 100, width: 40, height: 20 }, 'top', { left: 120, top: 74 }],
    ['below, centred', { left: 150, top: 100, width: 40, height: 20 }, 'bottom', { left: 120, top: 126 }],
    ['no room above: below', { left: 150, top: 10, width: 40, height: 20 }, 'top', { left: 120, top: 36 }],
    ['no room below: above', { left: 150, top: 275, width: 40, height: 20 }, 'bottom', { left: 120, top: 249 }],
    ['at the left edge', { left: 0, top: 100, width: 20, height: 20 }, 'top', { left: 8, top: 74 }],
    ['at the right edge', { left: 380, top: 100, width: 20, height: 20 }, 'top', { left: 292, top: 74 }],
  ] as const)('%s', (_n, trigger, placement, at) => {
    expect(tooltipPosition(trigger, bubble, view, placement)).toEqual(at);
  });
  it('a bubble wider than the window starts at the left edge', () => {
    expect(tooltipPosition({ left: 150, top: 100, width: 40, height: 20 }, { width: 600, height: 20 }, view, 'top').left).toBe(8);
  });
});
