/** The Hall's first read failed: it says so, asks again on a press, and Esc still leads out. The session list offers only records it can open. */
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import HallApp from '@/components/floor/hall/HallApp';
import { SessionDialog, type LogEntry } from '@/components/floor/hall/HallDialogs';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';

beforeAll(() => { Element.prototype.scrollIntoView = Element.prototype.scrollIntoView ?? (() => {}); });
afterEach(cleanup);

it('offers Try again, reads again, and leaves on Esc', async () => {
  let down = true;
  const source: FloorSource = { ...fixtureSource, hall: async (g) => (down ? { ok: false, error: 'offline' } : fixtureSource.hall(g)) };
  const onExit = vi.fn();
  const { container: c } = render(<HallApp source={source} gameId="rtai" onSelect={vi.fn()} onExit={onExit} onOpen={vi.fn()} />);
  await waitFor(() => expect(c.textContent).toContain('The Hall could not be read: offline'));
  // The text is on the page a moment before its keys listen, so press again until they do.
  await waitFor(() => {
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(onExit).toHaveBeenCalledTimes(1);
  });
  down = false;
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(c.querySelector('[data-role="hall-docket-item"]')).not.toBeNull());
});

it('a line of the session list opens its record only when there is one', () => {
  const line = (key: number, entryId: string): LogEntry => ({ key, entryId, name: entryId, action: 'Confirm', says: 'Said.', at: '2026-12-23T01:00:00.000Z', status: 'recorded' } as LogEntry);
  render(<SessionDialog log={[line(1, 'rtai:vision.feeling'), line(2, 'handoff')]} title="RTAI" has={(id) => id !== 'handoff'} onJump={vi.fn()} onClose={vi.fn()} />);
  expect(screen.getAllByRole('button', { name: 'Open record' })).toHaveLength(1);
});
