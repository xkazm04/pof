/** A failed check that names a report has one control that opens it, in a window that takes Escape for itself. */
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { OperationMatter } from '@/components/floor/hall/OperationMatter';
import type { MatterProps } from '@/components/floor/hall/parts';
import { useFloorKeys } from '@/components/floor/keys';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const REPORT = { path: 'reports/lamp.txt', name: 'lamp.txt', home: 'game', kind: 'text' };
const onBack = vi.fn();

function Matter({ report }: { report?: typeof REPORT }) {
  // Stands for the Hall's own keys behind the window.
  useFloorKeys({ scopes: ['map', 'hall'] }, { 'hall.back': onBack });
  const e = { id: 'op', name: 'lamp', gate: true, symbol: 'ai', op: { title: 'lamp', open: true, status: 'failed', kind: 'failing-gate', at: '2026-12-21T12:00:00.000Z', ...(report ? { report } : {}) } };
  const d = { gameId: 'gtai', byId: new Map(), areaName: () => undefined };
  const props = { e, d, q: {}, pick: () => {}, jump: () => {}, art: () => '', media: (p: string) => p } as unknown as MatterProps;
  return <OperationMatter {...props} />;
}

it('opens the report the check names, and Escape closes only that window', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('the lamp is off', { headers: { 'X-Poof-File': 'x' } })));
  const view = render(<Matter report={REPORT} />);
  fireEvent.click(screen.getByRole('button', { name: 'Open the report: reports/lamp.txt' }));
  await waitFor(() => expect(view.container.querySelector('dialog')).not.toBeNull());
  act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  expect(view.container.querySelector('dialog')).toBeNull();
  expect(onBack).not.toHaveBeenCalled();
});

it('shows nothing where no file is named', () => {
  render(<Matter />);
  expect(screen.queryByRole('button', { name: /Open the report/ })).toBeNull();
});
