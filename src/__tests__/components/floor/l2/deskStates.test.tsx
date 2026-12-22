/** The Desk around a record: what stays open, what is announced and what is said when a list cannot be read. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import DeskDialog from '@/components/floor/l2/DeskDialog';
import L2Page from '@/components/floor/l2/L2Page';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { floorFixture } from '@/lib/floor/fixtures';

afterEach(cleanup);
beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} })); });
afterEach(() => vi.unstubAllGlobals());

const settle = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const desk = (itemKey: string, source: FloorSource = fixtureSource) => (
  <div data-floor-theme="universal"><L2Page source={source} gameId="rtai" room="characters" kind="character" itemKey={itemKey} onBack={vi.fn()} onOpen={vi.fn()} /></div>
);
const byLabel = (c: HTMLElement, label: string) => c.querySelector(`[aria-label="${label}"]`) as HTMLElement;

describe('a dialog belongs to the record it was opened on', () => {
  it('Back to another record closes it, and coming back does not open it again', async () => {
    const { container, rerender } = render(desk('rivet'));
    await settle();
    fireEvent.click(byLabel(container, 'Sources and record details'));
    expect(container.querySelector('dialog')?.getAttribute('aria-label')).toContain('Rivet');
    rerender(desk('dent'));
    await settle();
    expect(container.querySelector('[data-role="l2-proof-title"]')?.textContent).toContain('Dent');
    expect(container.querySelector('dialog')).toBeNull();
    rerender(desk('rivet'));
    await settle();
    expect(container.querySelector('dialog')).toBeNull();
  });
});

describe('a list that could not be read is not an empty one', () => {
  const offline = { ok: false as const, error: 'offline' };
  /** A source whose directory (and rooms) answer until `down` is set, as after a server restart. */
  const flaky = () => {
    const net = { down: false, asked: 0 };
    const source: FloorSource = {
      ...fixtureSource, directory: undefined,
      l2Index: (g) => { net.asked++; return net.down ? Promise.resolve(offline) : fixtureSource.l2Index(g); },
      l1: (g, room) => (net.down ? Promise.resolve(offline) : fixtureSource.l1(g, room)),
    };
    return { net, source };
  };
  it('a refresh that fails keeps the pager and the list on the page', async () => {
    const { net, source } = flaky();
    const { container, rerender } = render(desk('rivet', source));
    await settle();
    expect(container.textContent).toContain('01 / 02');
    net.down = true;
    rerender(desk('rivet', { ...source }));
    await settle();
    expect(net.asked).toBe(2);
    expect(container.textContent).toContain('01 / 02');
  });
  it('a record the session already holds stays on the page when reading it again fails', async () => {
    const page = floorFixture('rtai').l2.pages.find((p) => p.key === 'dent');
    const none = () => undefined;
    const source: FloorSource = { ...fixtureSource, l2: () => Promise.resolve(offline), peek: { directory: none, l1: none, l2: () => page } as unknown as FloorSource['peek'] };
    const { container } = render(desk('dent', source));
    expect(container.querySelector('[data-role="l2-proof-title"]')?.textContent).toContain('Dent');
    await settle();
    expect(container.querySelector('[data-role="l2-proof-title"]')?.textContent).toContain('Dent');
    expect(container.textContent).not.toContain('could not be read');
  });
  it('... but not once the game no longer has it', async () => {
    const page = floorFixture('rtai').l2.pages.find((p) => p.key === 'dent');
    const none = () => undefined;
    const source: FloorSource = { ...fixtureSource, l2: () => Promise.resolve(offline), peek: { directory: none, l1: none, l2: () => page } as unknown as FloorSource['peek'] };
    const { container } = render(desk('dent-of-old', source));
    await settle();
    expect(container.textContent).toContain('No character at this address');
  });
  it('Browse says the list could not be read, and reads it again when asked', async () => {
    const { net, source } = flaky();
    net.down = true;
    const { container } = render(desk('rivet', source));
    await settle();
    fireEvent.click([...container.querySelectorAll('button')].find((b) => b.textContent?.includes('Browse')) as HTMLElement);
    const box = () => container.querySelector('dialog') as HTMLElement;
    expect(box().textContent).toContain('The list of records could not be read');
    expect(box().textContent).not.toContain('matches');
    net.down = false;
    fireEvent.click([...box().querySelectorAll('button')].find((b) => b.textContent === 'Try again') as HTMLElement);
    await settle();
    expect(box().textContent).toContain('Dent');
    expect(box().textContent).not.toContain('could not be read');
  });
  it('a story page keeps its room through a failed refresh, and says so when it never had it', async () => {
    const page = floorFixture('rtai').l2.pages.find((p) => p.item.kind === 'achievement');
    if (!page) throw new Error('fixture');
    const at = (source: FloorSource) => <div data-floor-theme="universal"><L2Page source={source} gameId="rtai" room="achievements" kind="achievement" itemKey={page.key} onBack={vi.fn()} onOpen={vi.fn()} /></div>;
    const { net, source } = flaky();
    const { container, rerender } = render(at(source));
    await settle();
    expect(container.textContent).toContain('The rest of the set');
    net.down = true;
    rerender(at({ ...source }));
    await settle();
    expect(container.textContent).toContain('The rest of the set');
    cleanup();
    const cold = render(at(source));
    await settle();
    expect(cold.container.textContent).toContain('Its room could not be read');
  });
});

describe('a step to the next record', () => {
  const tabs = (c: HTMLElement) => [...c.querySelectorAll('nav[aria-label="Details"] button')];
  const open = (c: HTMLElement) => tabs(c).find((b) => b.getAttribute('aria-pressed') === 'true')?.textContent;
  it('keeps the tab the reader opened, and falls back to the first where the next record has none like it', async () => {
    const at = (key: string, kind = 'weapon', room = 'weapons') => <div data-floor-theme="universal"><L2Page source={fixtureSource} gameId="rtai" room={room} kind={kind} itemKey={key} onBack={vi.fn()} onOpen={vi.fn()} /></div>;
    const keys = floorFixture('rtai').l2.pages.filter((p) => p.item.kind === 'weapon').map((p) => p.key);
    const { container, rerender } = render(at(keys[0]));
    await settle();
    const first = open(container);
    fireEvent.click(tabs(container).find((b) => b.textContent === 'Evidence') as HTMLElement);
    rerender(at(keys[1]));
    await settle();
    expect(open(container)).toBe('Evidence');
    expect(first).not.toBe('Evidence');
    rerender(at('rivet', 'character', 'characters'));
    await settle();
    expect(open(container)).toBe(tabs(container)[0].textContent);
  });
});

describe('what a screen reader hears', () => {
  it('names the record that is open now and its place in the list', async () => {
    const { container, rerender } = render(desk('rivet'));
    await settle();
    const said = container.querySelector('[data-role="l2-now"]');
    expect(said?.getAttribute('role')).toBe('status');
    expect(said?.textContent).toBe('Rivet, 1 of 2');
    rerender(desk('dent'));
    await settle();
    expect(container.querySelector('[data-role="l2-now"]')).toBe(said);
    expect(said?.textContent).toBe('Dent, 2 of 2');
  });
});

describe('a dialog and the pointer', () => {
  it('stays open when a text selection ends outside it, and closes on a press on the backdrop', () => {
    const onClose = vi.fn();
    const { container } = render(<DeskDialog title="Sources" onClose={onClose}><code>art/cast/rivet.png</code></DeskDialog>);
    const box = container.querySelector('dialog') as HTMLElement;
    // A drag from the text to the backdrop: the browser sends the click to what holds both, the dialog.
    fireEvent.mouseDown(container.querySelector('code') as HTMLElement);
    fireEvent.mouseUp(box);
    fireEvent.click(box);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.mouseDown(box);
    fireEvent.mouseUp(box);
    fireEvent.click(box);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('a record whose page breaks while it is drawn', () => {
  /** Rivet's record arrives without its stages, which its page cannot draw. */
  const broken = () => {
    const net = { broken: true };
    const source: FloorSource = { ...fixtureSource, peek: undefined, l2: async (g, k, key) => {
      const r = await fixtureSource.l2(g, k, key);
      return net.broken && key === 'rivet' && r.ok && r.data ? { ...r, data: { ...r.data, item: { ...r.data.item, pipeline: null } as unknown as typeof r.data.item } } : r;
    } };
    return { net, source };
  };
  const button = (c: HTMLElement, text: string) => [...c.querySelectorAll('button')].find((b) => b.textContent === text) as HTMLElement;
  it('says so on the Desk; the way back, the pager and the next record still work', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { net, source } = broken();
    const { container, rerender } = render(desk('rivet', source));
    await settle();
    expect(container.textContent).toContain('This record could not be drawn');
    expect(container.querySelector('[data-back]')).not.toBeNull();
    expect(container.textContent).toContain('01 / 02');
    rerender(desk('dent', source));
    await settle();
    expect(container.textContent).not.toContain('could not be drawn');
    expect(container.querySelector('[data-role="l2-proof-title"]')?.textContent).toContain('Dent');
    rerender(desk('rivet', source));
    await settle();
    net.broken = false;
    fireEvent.click(button(container, 'Try again'));
    await settle();
    expect(container.querySelector('[data-role="l2-proof-title"]')?.textContent).toContain('Rivet');
    vi.restoreAllMocks();
  });
});
