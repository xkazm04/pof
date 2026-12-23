/** Zooming, typing and the Key leave the plan alone (lane SHELL): its props keep their identity. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const seen = vi.hoisted(() => ({ renders: 0, zoom: null as null | ((r: number) => void) }));
vi.mock('@/components/floor/plan/PlanView', () => ({
  default: (p: { onZoom: (r: number) => void }) => { seen.renders += 1; seen.zoom = p.onZoom; return <div data-testid="plan-stub" />; },
}));
import FloorApp from '@/components/floor/FloorApp';

beforeEach(() => {
  seen.renders = 0;
  window.history.replaceState(null, '', '/layout?v=cockpit&g=rtai&sample=1');
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('the plan does not render again for a zoom, the Key or typing', async () => {
  render(<FloorApp gameId="rtai" title="RTAI" />);
  await screen.findByTestId('plan-stub');
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  const before = seen.renders;
  act(() => { seen.zoom?.(1.4); });
  await waitFor(() => expect(document.querySelector('[data-role="app-footer"]')?.textContent).toContain('140%'));
  fireEvent.click(screen.getByRole('button', { name: /^Key/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(seen.renders).toBe(before);
  // Propose shows the free lots while it is open: one render to show them, one to hide them, none for the typing.
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  fireEvent.click(screen.getByRole('button', { name: 'Propose an area' }));
  expect(seen.renders).toBe(before + 1);
  fireEvent.change(screen.getByLabelText('The area to propose'), { target: { value: 'Photo mode' } });
  expect(seen.renders).toBe(before + 1);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(seen.renders).toBe(before + 2);
});
