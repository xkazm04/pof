/** A window over the page that closes gives the focus back to the control it was opened from. */
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { createRef, StrictMode, useState, type ReactNode } from 'react';
import { floorFixture } from '@/lib/floor/fixtures';

vi.mock('@/components/floor/shell/sources', () => ({
  pickSource: async (g: 'rtai') => {
    const x = floorFixture(g), ok = <T,>(data: T) => ({ ok: true, data });
    return { ok: true, gameId: g, mode: 'api', l0: x.l0, theme: null, source: { l1: async () => ok(null), l2Index: async () => ok(x.l2.index), lore: async () => ok(null), hall: async () => ok(x.hall) } };
  },
}));
import { ProposeMenu } from '@/components/floor/shell/ProposeMenu';
import { KeysDialog } from '@/components/floor/shell/KeysDialog';
import { FindDialog, type FindHandle } from '@/components/floor/find/FindDialog';

beforeAll(() => {
  // jsdom has no modal dialogs: this one only takes the focus, as the browser's does.
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); this.querySelector<HTMLElement>('button')?.focus(); };
});
afterEach(cleanup);

function Host({ children }: { children: (close: () => void) => ReactNode }) {
  const [on, setOn] = useState(false);
  return <><button type="button" data-testid="opener" onClick={() => setOn(true)}>Open</button>{on ? children(() => setOn(false)) : null}</>;
}
const opened = (children: (close: () => void) => ReactNode, strict = false) => {
  const r = render(<Host>{children}</Host>, strict ? { wrapper: StrictMode } : undefined);
  const opener = r.getByTestId('opener');
  opener.focus();
  fireEvent.click(opener);
  expect(document.activeElement).not.toBe(opener);
  return { ...r, opener };
};
const find = (onOpen: () => void, onClose: () => void) => (
  <FindDialog handle={createRef<FindHandle>()} gameId="rtai" games={[{ id: 'rtai', title: 'RTAI' }]} art={() => ({ src: 'a.webp' })} media={(g, p) => `${g}/${p}`} onOpen={onOpen} onClose={onClose} />
);

it('Propose an area', () => {
  const { opener, getByRole } = opened((close) => <ProposeMenu at={{ left: 0, top: 0 }} game={{ id: 'rtai', title: 'RTAI' }} onClose={close} onCopied={close} />);
  fireEvent.click(getByRole('button', { name: 'Cancel' }));
  expect(document.activeElement).toBe(opener);
});

it('Keys and marks', () => {
  const { opener, getByRole } = opened((close) => <KeysDialog onClose={close} />);
  fireEvent.click(getByRole('button', { name: 'Close' }));
  expect(document.activeElement).toBe(opener);
});

it('Find, when it is closed; a result that opens takes the focus itself', async () => {
  const a = opened((close) => find(close, close));
  fireEvent.click(a.getByRole('button', { name: 'Close Find' }));
  expect(document.activeElement).toBe(a.opener);
  cleanup();
  const b = opened((close) => find(close, close));
  await waitFor(() => expect(b.container.querySelectorAll('[role="option"]').length).toBeGreaterThan(5));
  fireEvent.click(b.container.querySelectorAll('[role="option"]')[0]);
  await waitFor(() => expect(b.container.querySelector('dialog')).toBeNull());
  expect(document.activeElement).not.toBe(b.opener);
});

// `next dev` runs every effect twice: the second run must not take the window's own control for the opener.
it('Propose an area, with every effect run twice', () => {
  const { opener, getByRole } = opened((close) => <ProposeMenu at={{ left: 0, top: 0 }} game={{ id: 'rtai', title: 'RTAI' }} onClose={close} onCopied={close} />, true);
  fireEvent.click(getByRole('button', { name: 'Cancel' }));
  expect(document.activeElement).toBe(opener);
});
