/** The shortcuts dialog on the story board: its keys (O before a row is selected too) and its own marks, only there. */
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { KeysDialog } from '@/components/floor/shell/KeysDialog';
import { useFloorKeys, type KeyHandlers } from '@/components/floor/keys';

vi.mock('@/stores/gamesListStore', () => ({ useGamesList: () => ({ registered: [] }) }));
afterEach(cleanup);

const no = () => {};
type Surface = 'lore' | 'lorerecord' | 'punchcard';
function View({ surface, handlers }: { surface: Surface; handlers: KeyHandlers }) {
  useFloorKeys({ scopes: ['map', 'room'], surfaces: { room: surface } }, handlers);
  return null;
}
const text = (surface: Surface, handlers: KeyHandlers) => {
  render(<View surface={surface} handlers={handlers} />);
  return render(<KeysDialog onClose={no} />).container.textContent ?? '';
};

it('lists N, F and O and explains the board\u2019s marks', () => {
  const t = text('lore', { 'lore.search': no, 'lore.nextHole': no, 'lore.prevHole': no });
  for (const x of ['Search the board', 'Next missing cell or event', 'Open the page of the selected row', 'Squares after a name', 'Writing stops here', 'Pays off here']) expect(t).toContain(x);
  expect(t).not.toContain('What the marks mean');
});

it('a full record steps through its own kind, not the rooms of the wing', () => {
  render(<View surface="lorerecord" handlers={{ 'lore.prevRecord': no, 'lore.nextRecord': no, 'room.prev': no, 'room.next': no }} />);
  render(<View surface="lore" handlers={{}} />); // the shell, mounted last, only knows the room
  const t = render(<KeysDialog onClose={no} />).container.textContent ?? '';
  for (const x of ['On a story record', 'Previous or next record of this kind', 'Squares after a name']) expect(t).toContain(x);
  expect(t).not.toContain('room in the wing');
  expect(t).not.toContain('Open the page of the selected row');
});

it('keeps them off every other room', () => {
  const t = text('punchcard', {});
  expect(t).toContain('What the marks mean');
  expect(t).not.toContain('Squares after a name');
});
