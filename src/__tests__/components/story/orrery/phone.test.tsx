/**
 * The story map on a phone: one pane at a time. The map has the page and the record lies under it as a bar; a line,
 * the guide or a tab opens the record over the map, and Close or Esc brings the map back. jsdom lays nothing out, so
 * what is asserted is the state the stylesheet reads (`data-record`), the focus, and the stylesheet's own reach.
 */
import fs from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { OrreryView } from '@/components/story/orrery/OrreryView';
import { installCanvasStub, stubElementBox } from '@/__tests__/components/story/orrery/_canvas';
import { honestyGraph } from '@/__tests__/components/story/orrery/panelFixture';

const setWidth = (px: number) => vi.stubGlobal('matchMedia', (query: string) => ({
  matches: px <= Number(/max-width: (\d+)px/.exec(query)?.[1] ?? 0), media: query, addEventListener: () => undefined, removeEventListener: () => undefined,
}));

function mount(width: number) {
  setWidth(width);
  const { container } = render(<OrreryView datasets={[{ key: 'v', label: 'View', graph: honestyGraph() }]} />);
  const q = <T extends HTMLElement>(sel: string) => container.querySelector(sel) as T;
  const press = (el: HTMLElement, key: string) => act(() => { fireEvent.keyDown(el, { key }); });
  return {
    q,
    press,
    record: () => q('[data-role=orrery-root]').getAttribute('data-record'),
    toggle: () => q<HTMLButtonElement>('[data-role=orrery-recordbtn]'),
    tap: (el: HTMLElement) => act(() => { fireEvent.click(el); }),
    /** Walks the wheel with the keys to a line and opens it. */
    openLine: () => {
      const wheel = q('[data-role=orrery-canvas]');
      wheel.focus();
      act(() => { fireEvent.change(q('[data-role=orrery-search]'), { target: { value: 'l.half' } }); fireEvent.keyDown(q('[data-role=orrery-search]'), { key: 'Enter' }); });
      wheel.focus();
      press(wheel, 'Enter');
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'] });
  installCanvasStub();
  stubElementBox(390, 590);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the record on a phone', () => {
  it('starts closed, opens from its bar and closes again', () => {
    const { record, toggle, tap, q } = mount(390);
    expect(record()).toBe('closed');
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(toggle().getAttribute('aria-controls')).toBe(q('[data-role=orrery-panelbody]').id);
    tap(toggle());
    expect([record(), toggle().textContent, toggle().getAttribute('aria-expanded')]).toEqual(['open', 'Close', 'true']);
    tap(toggle());
    expect([record(), toggle().textContent]).toEqual(['closed', 'Open']);
  });

  it('a tab opens it on that tab', () => {
    const { record, tap, q } = mount(390);
    tap(q('[role=tab]:nth-child(2)'));
    expect(record()).toBe('open');
    expect(q('[data-role=orrery-panel-title]').textContent).toBe('Audit');
  });

  it('a line of the wheel opens it, and the focus goes with it', () => {
    const { record, openLine, q } = mount(390);
    openLine();
    expect(record()).toBe('open');
    expect(q('[data-role=orrery-panel]').contains(document.activeElement)).toBe(true);
  });

  it('Esc closes the line first, then the record, and leaves the focus on the bar', () => {
    const { record, openLine, press, toggle, q } = mount(390);
    openLine();
    press(document.activeElement as HTMLElement, 'Escape');
    expect(q('[data-role=orrery-detail]')).toBeNull();
    expect(record()).toBe('open');
    press(q('[data-role=orrery-panelbody]'), 'Escape');
    expect(record()).toBe('closed');
    expect(document.activeElement).toBe(toggle());
  });

  it('the guide opens it, and closing the record puts the guide away', () => {
    const { record, tap, toggle, q } = mount(390);
    const guide = q('button[aria-label="How to read the wheel"]');
    tap(guide);
    expect(record()).toBe('open');
    tap(toggle());
    expect([record(), guide.getAttribute('aria-expanded')]).toEqual(['closed', 'false']);
  });
});

describe('a wide window', () => {
  it('keeps Esc in the panel as it was: the guide stays open', () => {
    const { tap, press, q } = mount(1440);
    tap(q('button[aria-label="How to read the wheel"]'));
    press(q('[data-role=orrery-panelbody]'), 'Escape');
    expect(q('[data-role=orrery-wcard]')).not.toBeNull();
  });

  it('gets nothing from the phone styles but three hooks with no box of their own', () => {
    const css = fs.readFileSync('src/components/story/orrery/themes/phone.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const outside = css.slice(0, css.indexOf('@media')).replace(/\s+/g, ' ').trim();
    expect([...outside.matchAll(/\{([^}]*)\}/g)].map((m) => m[1].trim())).toEqual(['display: contents;', 'display: none;']);
    const folds = fs.readFileSync('src/components/floor/hall/onePane.ts', 'utf8').match(/max-width: \d+px/)![0];
    expect(css.match(/@media \(([^)]+)\)/)![1]).toBe(folds);
    expect(fs.readFileSync('src/components/story/StoryPage.module.css', 'utf8').match(/@media \(([^)]+)\)/)![1]).toBe(folds);
  });
});
