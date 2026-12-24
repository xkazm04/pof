/** The strip under a record page: links to nowhere by name, the count of links left out, and a row where the page has none. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LinkNotes } from '@/components/floor/l2/LinkNotes';
import type { DeskContext } from '@/components/floor/l2/L2Page';
import type { FloorL2Item } from '@/lib/floor/types';

const open = vi.fn();
const ctx = { open, page: { key: 'first-light' }, dir: { entries: [{ kind: 'pipeline', key: 'keys.brass', name: 'Brass key', room: 'keys', rowId: 'brass' }], rooms: {} } } as unknown as DeskContext;
const links = [{ kind: 'pipeline', key: 'keys.brass', desc: 'It unlocks it' }];
const show = (item: object) => render(<LinkNotes ctx={ctx} item={item as FloorL2Item} />);
afterEach(cleanup);

describe('LinkNotes', () => {
  it('names a link that leads nowhere, as text and not as a control, and says what is left out', () => {
    show({ kind: 'pipeline', linksLost: [{ name: 'doors: north', why: 'It opens it' }], linksCut: 6 });
    expect(screen.getByText('doors: north')).toBeTruthy();
    expect(screen.getByText('not found')).toBeTruthy();
    expect(screen.getByText('6 more links are not listed here.')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
  it('draws the linked records on a page that has no row for them', () => {
    show({ kind: 'achievement', links });
    fireEvent.click(screen.getByRole('button', { name: /Brass key/ }));
    expect(open).toHaveBeenCalledWith('pipeline', 'keys.brass');
  });
  it('stays away when the page draws its own links', () => {
    expect(show({ kind: 'asset', links }).container.firstChild).toBeNull();
  });
});
