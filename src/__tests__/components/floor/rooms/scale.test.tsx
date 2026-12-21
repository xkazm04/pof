/**
 * The Punchcard at 10x the prototype's scale (port plan section 7, Q0 risk 4): 64,760 synthetic rows in one room.
 * The index is built once; a keystroke runs one pass over it and the table mounts one page, windowed.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import RoomPage from '@/components/floor/rooms/RoomPage';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { floorFixture } from '@/lib/floor/fixtures';
import { makeScaleCollections, SCALE_GAME_ID } from '@/lib/floor/fixtures/scale';
import type { FloorL1 } from '@/lib/floor/types';
import { indexRoom } from '@/components/floor/rooms/model/catalog';
import { deriveView, initialView, PAGE_SIZE } from '@/components/floor/rooms/model/view';
import { scaleSource as makeScaleSource } from '@/components/floor/rooms/scaleSource';
import { FloorL0Schema } from '@/lib/floor/types';

afterEach(cleanup);

const collections = makeScaleCollections(floorFixture('pof').l1, { scale: 10 });
const items = collections.find((c) => c.node === 'items') as FloorL1;
/** Every synthetic row in one room, on the items room's facets: the 10x gate in a single table. */
const everything: FloorL1 = { ...items, node: 'everything', title: 'Everything (synthetic)', rows: collections.flatMap((c) => c.rows), total: undefined };

const scaleSource: FloorSource = {
  ...fixtureSource,
  l0: async () => ({ ok: false, error: 'the synthetic set has no plan' }),
  l1: async (_g, room) => ({ ok: true, data: room === 'everything' ? everything : collections.find((c) => c.node === room) ?? null }),
  l2Index: async () => ({ ok: true, data: {} }),
  theme: async () => ({ ok: true, data: null }),
};

describe('Punchcard at 10x scale', () => {
  it('holds 64,760 rows', () => {
    expect(everything.rows).toHaveLength(64760);
  });

  it('indexes once and derives a narrowed view in one pass', () => {
    let t = performance.now();
    const idx = indexRoom(everything);
    const indexMs = performance.now() - t;
    expect(idx.entries).toHaveLength(64760);
    const v = initialView(idx, 'library');
    t = performance.now();
    const d = deriveView(idx, { ...v, q: 'ashen oath' });
    const keyMs = performance.now() - t;
    expect(d.visible.length).toBeGreaterThan(0);
    expect(d.visible.every((e) => e.nn.includes('ashen') && e.nn.includes('oath'))).toBe(true);
    // Budgets with headroom for a loaded CI box; the measured numbers are printed for the report.
    expect(indexMs).toBeLessThan(6000);
    expect(keyMs).toBeLessThan(600);
    process.stdout.write(`[scale] index ${indexMs.toFixed(0)} ms, one keystroke ${keyMs.toFixed(0)} ms over ${idx.entries.length} rows\n`);
  });

  it('mounts at most one page of rows, windowed, and typing never mounts more', async () => {
    const onOpen = vi.fn();
    const { container: c } = render(<RoomPage source={scaleSource} gameId={SCALE_GAME_ID} room="everything" onOpen={onOpen} onBack={vi.fn()} theme={null} />);
    await waitFor(() => expect(c.querySelector('[data-role="l1-table-head"]')).not.toBeNull(), { timeout: 15000 });
    await act(async () => {});
    const rows = () => c.querySelectorAll('[data-role="l1-table-row"]').length;
    expect(rows()).toBeGreaterThan(0);
    expect(rows()).toBeLessThanOrEqual(PAGE_SIZE);
    expect(c.querySelector('[data-role="l1-pager"]')?.textContent).toMatch(/of [\d,]+/);
    const input = c.querySelector<HTMLInputElement>('[data-role="l1-search"]') as HTMLInputElement;
    for (const q of ['a', 'as', 'ash', 'ashe', 'ashen']) {
      fireEvent.change(input, { target: { value: q } });
      expect(rows()).toBeLessThanOrEqual(PAGE_SIZE);
    }
    await waitFor(() => expect([...c.querySelectorAll('[data-role="l1-table-row"] b')].every((b) => /ashen/i.test(b.textContent ?? ''))).toBe(true));
    // The strip still draws the whole room, binned to the screen.
    const ribbon = c.querySelector('[data-role="l1-strip-track"] div');
    expect(ribbon?.children.length).toBeLessThanOrEqual(480);
  }, 30000);

  it('the dev-flag source serves only the synthetic game, with a plan that parses and labels itself synthetic', async () => {
    const src = makeScaleSource();
    const l0 = await src.l0(SCALE_GAME_ID);
    expect(l0.ok && FloorL0Schema.safeParse(l0.data).success).toBe(true);
    expect((await src.l0('pof')).ok).toBe(false);
    const { container: c } = render(<RoomPage source={src} gameId={SCALE_GAME_ID} room="items" onOpen={vi.fn()} onBack={vi.fn()} />);
    await waitFor(() => expect(c.querySelector('[data-role="l1-mast"]')).not.toBeNull(), { timeout: 15000 });
    expect(c.querySelector('[data-role="l1-mast"]')?.textContent).toContain('Synthetic');
    expect(c.querySelector('[data-role="l1-rail"]')?.textContent).not.toContain('Graphics');
    expect(c.querySelectorAll('[data-role="l1-table-row"]').length).toBeLessThanOrEqual(PAGE_SIZE);
  }, 30000);
});
