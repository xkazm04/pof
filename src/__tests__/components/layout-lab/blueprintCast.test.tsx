import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Cast } from '@/components/layout-lab/game/blueprint/Cast';
import { draftChanges, facets, keyFirst, projectIndex, toggle } from '@/components/layout-lab/game/blueprint/castModel';
import type { CastProps } from '@/components/layout-lab/game/blueprint/shared';
import { castSchema, characterIdSchema, type CastData, type CastPerson } from '@/lib/games/blueprint/cast';

const id = characterIdSchema.parse('fixture');
const source = {
  game: 'gtai', personId: id, file: 'test.jpg', thumbnail: 'test-small.jpg', group: 'test',
  title: 'Source portrait', caption: 'Character concept', source: 'portrait.jpg', crop: null, px: [512, 512],
};
const template = castSchema.parse({
  people: [{
    game: 'gtai', id, name: 'Test Pilot', alias: 'Ace', role: 'Flight lead', kind: 'protagonist',
    extra: false, summary: 'Test pilot', lore: 'A **pilot** at work.', docs: [{ title: 'Casting log', text: 'Record' }],
    look: { status: 'approved', image: source.file }, references: [], portrait: source, images: [source],
    draft: { notes: 'Existing note' }, revision: 3, seed: null, lines: [], rounds: [], voice: null, voiceCount: 0,
    production: { catalog: 'contracts', id: 'quest-7' }, links: [],
  }],
  groups: [{ game: 'gtai', name: 'Protagonist', id: 'role-protagonist', length: null, ids: [id] }],
  acts: [{ game: 'gtai', name: 'Act one', id: 'act1', length: null, ids: [id] }],
  gallery: [source], library: [],
});
const pilot = template.people[0]!;
const open = vi.fn(), onSaved = vi.fn(), evidence = vi.fn();

function show(address: CastProps['address'] = {}, data: CastData = template) {
  return render(<Cast data={data} address={address} game="gtai" href={to => '#' + (to.character ?? to.group ?? '')}
    open={open} onSaved={onSaved} evidence={evidence} tools={null} />);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  // jsdom does not expose the native dialog lifecycle.
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
});

describe('Cast collection projections', () => {
  it('keeps source marks separate from the working selection and filters by all alias terms', () => {
    const person = { ...pilot, draft: { files: [] } };
    const index = projectIndex({ ...template, people: [person] }, 'gtai');
    expect(index.art(person)).toEqual([]);
    expect(index.match('LEAD ace', 'drawn')).toEqual([person]);
    expect(index.match('lead', 'empty')).toEqual([]);
    expect(index.match('lead', 'looks')).toEqual([person]);
    expect(index.match('lead', 'voiced')).toEqual([]);
    expect(facets.map(f => f.onFile(person))).toEqual([true, true, true, false]);
    expect(projectIndex(template, 'pof').match('', 'all')).toEqual([]);
  });

  it('keeps key art first and unrelated changes and sources intact', () => {
    const files = ['a', 'b', 'c'];
    expect(toggle(files, 'b')).toEqual(['a', 'c']);
    expect(toggle(files, 'd')).toEqual(['a', 'b', 'c', 'd']);
    expect(draftChanges(pilot, { files: keyFirst(files, 'b') }))
      .toEqual({ notes: 'Existing note', files: ['b', 'a', 'c'] });
    expect(files).toEqual(['a', 'b', 'c']);
    expect(pilot.draft).toEqual({ notes: 'Existing note' });
  });

  it('limits mounted results while the full tenfold roster remains searchable', () => {
    const people: CastPerson[] = Array.from({ length: 460 }, (_, i) =>
      ({ ...pilot, name: 'Pilot ' + i, id: characterIdSchema.parse('pilot-' + i) }));
    const group = { ...template.acts[0]!, ids: people.map(p => p.id) };
    const { container } = show({}, { ...template, people, acts: [group] });
    const field = screen.getByRole('searchbox', { name: 'Find a character' });
    fireEvent.change(field, { target: { value: 'pilot' } });
    expect(screen.getByText('460 matches')).toBeTruthy();
    const rows = container.querySelectorAll('[data-person]');
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThanOrEqual(40);
    fireEvent.change(field, { target: { value: 'pilot 459' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(open).toHaveBeenLastCalledWith({ character: 'pilot-459', sheet: 'lore' });
  });
});

describe('Cast navigation and drafts', () => {
  it('navigates through the host codec and preserves the group on the sheet', () => {
    show({ group: 'act1' });
    fireEvent.click(screen.getByRole('link', { name: /Test Pilot/ }));
    expect(open).toHaveBeenCalledWith({ character: id, group: 'act1', sheet: 'lore' });
    cleanup();
    show({ character: id, group: 'act1', sheet: 'lore' });
    const tab = screen.getByRole('link', { name: 'Lore' });
    fireEvent.keyDown(tab, { key: 'ArrowLeft' });
    expect(open).toHaveBeenLastCalledWith({ character: id, group: 'act1', sheet: 'connections' });
  });

  it('routes a quest association to the exact production entity', () => {
    show({ character: id, sheet: 'connections' });
    fireEvent.click(screen.getByRole('button', { name: /Quest package/ }));
    expect(evidence).toHaveBeenCalledWith('contracts', 'quest-7');
  });

  it('does not execute raw HTML or fetch embedded images from a lore edit', () => {
    const lore = '<iframe src="//invalid"></iframe>\n\n![remote](https://invalid/test)';
    const { container } = show({ character: id }, { ...template, people: [{ ...pilot, lore }] });
    expect(container.querySelector('.bio iframe, .bio img')).toBeNull();
    expect(container.querySelector('.bio')?.textContent).toContain('remote');
  });

  it('retains the editor buffer after a failed POST and only accepts a matching revision', async () => {
    const send = vi.fn()
      .mockResolvedValueOnce(Response.json({ success: false, error: 'Concurrent revision' }, { status: 409 }))
      .mockResolvedValueOnce(Response.json({ success: true, data: { game: 'gtai', id, revision: 4, draft: { bio: 'Updated', notes: 'Existing note' } } }));
    vi.stubGlobal('fetch', send);
    show({ character: id });
    fireEvent.click(screen.getByRole('button', { name: 'Edit lore' }));
    const dialog = within(screen.getByRole('dialog'));
    const field = dialog.getByRole('textbox');
    fireEvent.change(field, { target: { value: 'Updated' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Save draft' }));
    expect(await dialog.findByText('Concurrent revision')).toBeTruthy();
    expect(onSaved).not.toHaveBeenCalled();
    expect((field as HTMLTextAreaElement).value).toBe('Updated');
    expect(send.mock.calls[0]?.[0]).toBe('/api/games/blueprint/draft');
    expect(await new Response(send.mock.calls[0]?.[1].body).json()).toEqual({
      game: 'gtai', id, revision: 3, draft: { notes: 'Existing note', bio: 'Updated' },
    });
    fireEvent.click(dialog.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ ...pilot, revision: 4,
      draft: { notes: 'Existing note', bio: 'Updated' } }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
