import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { existsSync, readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import Page from '@/components/studies/loose-ends/Page';
import styles from '@/components/studies/loose-ends/Page.module.css';
import shared from '@/components/floor/shared/Page.module.css';
import { StudiesRoom } from '@/components/studies/StudiesRoom';
import { floorHref } from '@/lib/floor/url';
import { study } from '@/lib/studies/loose-ends/study';
import type { StudyPageProps, StudyWorld } from '@/lib/studies/world';

const href = (room: string) => floorHref({ gameId: 'game', at: { layer: 'room', room } });
const world: StudyWorld = {
  game: 'game', title: 'Game', now: '2026-12-29', collections: [], records: [], history: [], edges: [],
  nodes: [
    { id: 'a', name: 'Stone arch', kind: 'lore', text: '', href: href('lore') },
    { id: 'b', name: 'The Stone Arch', kind: 'quest', text: '', href: href('quests') },
    ...['Third', 'Fourth', 'Fifth'].map((name) => ({ id: name, name, kind: 'character' as const, text: '' })),
  ],
  lost: ['a', 'Third', 'Fourth', 'Fifth'].map((from) => ({ from, to: 'record:items/key', why: 'Names the key' })),
};

function props(w = world, query = ''): StudyPageProps {
  const params = new URLSearchParams(query);
  return { gameId: w.game, query: params, data: study(w, params), busy: false, ask: vi.fn() };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('shows what was checked when empty, and keeps zero-count filters available', () => {
  render(<Page {...props({ ...world, nodes: [], lost: [] })} />);
  expect(screen.getByRole('status').textContent).toMatch(/Nothing is loose.*game net.*record contents.*names/);
  const filters = screen.getByRole('group', { name: 'Filter loose ends' });
  expect(within(filters).getAllByRole('button', { pressed: false })).toHaveLength(5);
  expect(within(filters).getAllByRole('button').every((button) => button.textContent?.startsWith('0'))).toBe(true);
});

it('links the primary and related nodes through NetDoor and folds more than three related entries', () => {
  render(<Page {...props()} />);
  expect(screen.getByRole('heading', { name: 'Missing references' })).toBeTruthy();
  expect(screen.getByText('Add the target or correct the reference.', { exact: false })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Stone arch' }).getAttribute('href')).toContain('lore');
  expect(screen.getByRole('link', { name: 'The Stone Arch' }).getAttribute('href')).toContain('quests');
  expect(screen.queryByRole('link', { name: 'key' })).toBeNull();
  const summary = screen.getByText('Related entries (4)');
  const details = summary.closest('details')!;
  expect(details.open).toBe(false);
  expect(within(details).queryByText('Fourth')).toBeNull();
  details.open = true;
  fireEvent(details, new Event('toggle'));
  expect(within(details).getByRole('link', { name: 'Stone arch' })).toBeTruthy();
  expect(within(details).getByText('Fourth').tagName).toBe('SPAN');
});

it('uses data, busy and ask for filtering, keeps native controls focusable, and resets the offset', () => {
  const initial = props();
  const { rerender } = render(<Page {...initial} />);
  const button = screen.getByRole('button', { name: '1 Possible duplicates', pressed: false });
  expect(button.tagName).toBe('BUTTON');
  button.focus();
  expect(document.activeElement).toBe(button);
  fireEvent.click(button);
  expect(initial.ask).toHaveBeenLastCalledWith({ kind: 'twice', offset: null });

  rerender(<Page {...initial} query={new URLSearchParams('kind=twice')} busy />);
  expect(screen.getByRole('region', { name: 'Loose ends results' }).getAttribute('aria-busy')).toBe('true');
  expect(screen.getByRole('status').textContent).toContain('Reading loose ends');
  expect(screen.getByRole('heading', { name: 'Missing references' })).toBeTruthy();
  fireEvent.click(button);
  expect(initial.ask).toHaveBeenCalledTimes(1);

  rerender(<Page {...props(world, 'kind=twice')} ask={initial.ask} />);
  expect(screen.queryByRole('heading', { name: 'Missing references' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '1 Possible duplicates', pressed: true }));
  expect(initial.ask).toHaveBeenLastCalledWith({ kind: null, offset: null });

  rerender(<Page {...props(world, 'kind=waiting')} />);
  expect(screen.getByRole('status').textContent).toContain('No loose ends on this page');
});

const large = {
  ...world, nodes: world.nodes.slice(0, 1),
  lost: Array.from({ length: 2000 }, (_, i) => ({ from: 'a', to: `record:${'long'.repeat(100)}${String(i).padStart(4, '0')}`, why: 'test' })),
};

it('pages through a 2,000-row answer with bounded DOM work', () => {
  const initial = props(large, 'kind=missing');
  const view = (p: StudyPageProps) => <Page {...p} />;
  const { rerender } = render(view(initial));
  const next = screen.getByRole('button', { name: 'Show more' });
  next.focus();
  expect(document.activeElement).toBe(next);
  expect(screen.getByText('Showing 1–100')).toBeTruthy();
  for (let offset = 100; offset <= 1900; offset += 100) {
    fireEvent.click(next);
    expect(initial.ask).toHaveBeenLastCalledWith({ offset: String(offset) });
    rerender(view({ ...props(large, `kind=missing&offset=${offset}`), ask: initial.ask }));
    expect(screen.getByText(`Showing ${offset + 1}–${offset + 100}`)).toBeTruthy();
    expect(document.querySelectorAll('a[href]')).toHaveLength(100);
  }
  expect(next.getAttribute('aria-disabled')).toBe('true');
  expect(document.activeElement).toBe(next);
  fireEvent.click(screen.getByRole('button', { name: 'Previous page' }));
  expect(initial.ask).toHaveBeenLastCalledWith({ offset: '1800' });
});

it('fits rows and keyboard controls in a 390 px Chromium viewport', async () => {
  const executablePath = chromium.executablePath();
  const browser = await chromium.launch({
    ...(existsSync(executablePath) ? { executablePath } : { channel: 'chrome' }),
    args: ['--disable-crash-reporter'],
  });
  try {
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const css = (file: string, classes: Record<string, string>) =>
      readFileSync(file, 'utf8').replace(/\.([a-z][\w-]*)/gi, (_, name: string) => `.${classes[name]}`);
    const markup = renderToStaticMarkup(<main className={shared.room}><div className={shared.page}>
      <Page {...props(large, 'kind=missing')} />
    </div></main>);
    await phone.setContent(`<!doctype html><meta charset="utf-8"><style>
      body { margin: 0; --font-ui: sans-serif; --accent-2: blue; }
      ${css('src/components/floor/shared/Page.module.css', shared)}
      ${css('src/components/studies/loose-ends/Page.module.css', styles)}
      </style>${markup}`);
    const fitted = await phone.locator('button, li, li p, li strong, li a').evaluateAll((elements) =>
      elements.every((element) => {
        const { left, right } = element.getBoundingClientRect();
        return left >= 0 && right <= innerWidth && element.scrollWidth <= element.clientWidth;
      }));
    expect(fitted).toBe(true);
    await phone.keyboard.press('Tab');
    expect(await phone.getByRole('button', { name: '2000 Missing references' }).evaluate((button) =>
      button === document.activeElement && getComputedStyle(button).outlineStyle === 'solid')).toBe(true);
    const next = phone.getByRole('button', { name: 'Show more' });
    await phone.getByRole('button', { name: 'Previous page' }).focus();
    await phone.keyboard.press('Tab');
    expect(await next.evaluate((button) => button === document.activeElement && button.getBoundingClientRect().right <= innerWidth)).toBe(true);
  } finally {
    await browser.close();
  }
});

it('loads the loose ends page from the existing room and fetches its requested filter', async () => {
  const fetched = vi.fn(async (url: string) => new Response(JSON.stringify({
    success: true, data: study(world, new URL(url, 'http://localhost').searchParams),
  })));
  vi.stubGlobal('fetch', fetched);
  render(<StudiesRoom gameId="game" room="study-loose-ends" onBack={vi.fn()} />);
  const filter = await screen.findByRole('button', { name: '1 Possible duplicates' });
  expect(fetched.mock.calls[0][0]).toContain('/api/games/game/study/loose-ends');
  fireEvent.click(filter);
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'Missing references' })).toBeNull());
  expect(fetched.mock.calls.at(-1)?.[0]).toContain('kind=twice');
  expect(screen.queryByRole('heading', { name: 'Missing references' })).toBeNull();
});
