/** Shared harness for the Floor Plan tests: a fetch stub for the status routes, the posts it saw, and the mount. */
import { afterEach, beforeAll, beforeEach, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { FloorPlan } from '@/components/layout-lab/game/floorplan';

type Reply = { status: number; body: unknown };
export const ok = (data: unknown): Reply => ({ status: 200, body: { success: true, data } });
export const fail = (status: number, error: string): Reply => ({ status, body: { success: false, error } });

export function stub(status: () => Reply, action: (body: unknown) => Reply = () => ok({ inboxId: 'i-1', snapshotAt: 'now' })) {
  const fn = vi.fn((url: string, init?: RequestInit) => {
    let r: Reply;
    if (url.endsWith('/status/gate')) r = ok({ token: 'tok-1', expiresAt: Date.now() + 600_000 });
    else if (url.endsWith('/status/actions')) r = action(JSON.parse(String(init?.body)));
    else if (url.endsWith('/status')) r = status();
    else r = fail(404, 'unexpected');
    return Promise.resolve({ status: r.status, json: () => Promise.resolve(r.body) });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}
export const posts = (fn: ReturnType<typeof stub>) => fn.mock.calls.filter(([u]) => String(u).endsWith('/status/actions'));
export const sent = (fn: ReturnType<typeof stub>) => posts(fn).map(([, init]) => ({
  body: JSON.parse(String(init?.body)), gate: (init?.headers as Record<string, string>)['x-poof-gate'],
}));

/** jsdom has no scrollIntoView; there is no auto-cleanup; each test starts with no last visit stored. */
export function setupFloorPlanEnv() {
  beforeAll(() => { Element.prototype.scrollIntoView = () => {}; });
  beforeEach(() => window.localStorage.clear());
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
}

export const mount = () => render(<FloorPlan gameId="lanternfall" title="Lanternfall" fallback={<p data-testid="facts">facts</p>} />);
export const room = (id: string) => screen.getByTestId(`fp-room-${id}`);
export async function openRoom(label: string) {
  await screen.findByTestId('fp-plan');
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^Open ${label}:`) }));
  return screen.findByTestId('fp-room-hall');
}
