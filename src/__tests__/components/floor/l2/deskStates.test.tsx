/** The Desk around a record: what stays open, what is announced and what is said when a list cannot be read. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import L2Page from '@/components/floor/l2/L2Page';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';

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
