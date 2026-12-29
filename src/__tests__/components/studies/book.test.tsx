import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import Page from '@/components/studies/book/Page';
import { StudiesRoom } from '@/components/studies/StudiesRoom';
import { floorHref } from '@/lib/floor/url';
import { bookMarkdown, bookOf } from '@/lib/studies/book/book';
import { study } from '@/lib/studies/book/study';
import type { StudyPageProps, StudyWorld } from '@/lib/studies/world';

const href = floorHref({ gameId: 'tide', at: { layer: 'room', room: 'design-rules' } });
const world = (count: number): StudyWorld => ({
  game: 'tide', title: 'The Tide', now: '2026-12-29', collections: [], records: [], lost: [], history: [],
  nodes: Array.from({ length: count }, (_, i) => ({
    id: 'rule:' + i, name: 'Rule ' + i, kind: 'rule',
    text: i === 0 ? 'Unbroken'.repeat(100) : 'The sea rises.',
    ...(i === 0 ? { href } : {}),
  })),
  edges: count > 1 ? [{ from: 'rule:1', to: 'rule:0', how: 'links', why: 'related' }] : [],
});

function props(count: number, extra: Partial<StudyPageProps> = {}): StudyPageProps {
  return { gameId: 'tide', data: { book: bookOf(world(count)) }, busy: false, query: new URLSearchParams(), ask: vi.fn(), ...extra };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('says there is no book and shows the seven gaps of an empty design', () => {
  const view = render(<Page {...props(0, { data: undefined })} />);
  expect(screen.getByText('There is no design book to read yet.')).toBeTruthy();
  view.rerender(<Page {...props(0)} />);
  expect(screen.getAllByText('Nothing is written here yet.')).toHaveLength(7);
  expect(within(screen.getByRole('list', { name: 'Gaps in the book' })).getAllByRole('listitem')).toHaveLength(7);
  expect(screen.getByText('Words').nextElementSibling?.textContent).toBe('0');
});

it('shows the last data while busy and asks for or clears the chapter through the page contract', () => {
  const ask = vi.fn(), initial = props(1, { ask });
  const view = render(<Page {...initial} />);
  const select = screen.getByRole('combobox', { name: 'Read' }) as HTMLSelectElement;
  fireEvent.change(select, { target: { value: 'rules' } });
  expect(ask).toHaveBeenLastCalledWith({ chapter: 'rules' });
  const query = new URLSearchParams('chapter=rules');
  view.rerender(<Page {...initial} query={query} busy />);
  expect((screen.getByRole('button', { name: 'Save as a file' }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByRole('status').textContent).toContain('Reading the book');
  expect(screen.getByRole('heading', { name: 'The story' })).toBeTruthy();
  view.rerender(<Page {...initial} query={query} data={study(world(1), query)} />);
  expect(select.value).toBe('rules');
  expect(screen.queryByRole('heading', { name: 'The story' })).toBeNull();
  fireEvent.change(select, { target: { value: '' } });
  expect(ask).toHaveBeenLastCalledWith({ chapter: null });
});

it('offers the same Markdown as a file and prints the reading view', async () => {
  const create = vi.fn((_blob: Blob) => 'blob:book');
  const revoke = vi.fn();
  const url = globalThis.URL;
  vi.stubGlobal('URL', class extends url {
    static createObjectURL = create;
    static revokeObjectURL = revoke;
  });
  const download = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const print = vi.spyOn(window, 'print').mockImplementation(() => {});
  render(<Page {...props(1)} />);
  fireEvent.click(screen.getByRole('button', { name: 'Save as a file' }));
  expect(download.mock.contexts[0]).toMatchObject({ download: 'The Tide.md', href: 'blob:book' });
  const read = new FileReader();
  const text = await new Promise((resolve) => {
    read.onload = () => resolve(read.result);
    read.readAsText(create.mock.calls[0][0]);
  });
  expect(text).toBe(bookMarkdown(bookOf(world(1))));
  expect(revoke).toHaveBeenCalledWith('blob:book');
  fireEvent.click(screen.getByRole('button', { name: 'Print' }));
  expect(print).toHaveBeenCalledOnce();
});

it('keeps the contents, door links and all 2,000 entries addressable in reading order', () => {
  render(<Page {...props(2000)} />);
  const contents = screen.getByRole('navigation', { name: 'Table of contents' });
  const jump = within(contents).getByRole('link', { name: 'What always holds' });
  const target = document.getElementById(jump.getAttribute('href')!.slice(1))!;
  expect(target.textContent).toBe('What always holds');
  jump.focus();
  expect(document.activeElement).toBe(jump);
  const article = screen.getByRole('article');
  const entries = within(article).getAllByRole('heading', { level: 4 });
  expect(entries).toHaveLength(2000);
  expect(entries.at(-1)?.textContent).toBe('Rule 1999');
  const doors = within(article).getAllByRole('link', { name: 'Rule 0' });
  expect(doors).toHaveLength(2);
  for (const door of doors) expect(door.getAttribute('href')).toContain('at=design-rules');
  expect(within(article).queryByRole('link', { name: 'Rule 1' })).toBeNull();
});

it('draws the endpoint answer in the existing room and asks it for the selected chapter', async () => {
  const fetched = vi.fn(async (url: string) => {
    const query = new URL(url, 'http://localhost').searchParams;
    return Response.json({ success: true, data: study(world(1), query) });
  });
  vi.stubGlobal('fetch', fetched);
  render(<StudiesRoom gameId="tide" room="study-book" onBack={() => {}} />);
  const select = await screen.findByRole('combobox', { name: 'Read' });
  expect(screen.getByRole('link', { name: 'Rule 0' })).toBeTruthy();
  fireEvent.change(select, { target: { value: 'people' } });
  await waitFor(() => expect(within(screen.getByRole('article')).queryByRole('heading', { name: 'What always holds' })).toBeNull());
  expect(screen.getByText('The people. Nothing is written here yet.')).toBeTruthy();
  expect(fetched.mock.calls.map(([url]) => url)).toEqual([
    '/api/games/tide/study/book?', '/api/games/tide/study/book?chapter=people',
  ]);
});

it('fits the themed Studies room at 390 px and supports keyboard navigation and print with 2,000 entries', async () => {
  const { build } = await import('vite');
  const entry = 'virtual:book-browser.tsx';
  const built = await build({
    configFile: false,
    logLevel: 'error',
    oxc: { jsx: { runtime: 'automatic' } },
    resolve: { alias: { '@': resolve('src') } },
    plugins: [{
      name: 'book-browser',
      enforce: 'pre',
      resolveId: (id) => [entry, 'next/server'].includes(id) ? '\0' + id : undefined,
      load(id) {
        // The shared API module also exports server response helpers. Keep Next's server runtime out of the browser.
        if (id === '\0next/server') return 'export const NextResponse = undefined;';
        if (id !== '\0' + entry) return;
        return `
        import { createRoot } from 'react-dom/client';
        import { StudiesRoom } from '@/components/studies/StudiesRoom';
        import '@/app/globals.css';
        import '@/components/floor/tokens/tokens.generated.css';
        import '@/components/floor/tokens/fonts.css';
        createRoot(document.getElementById('root')).render(
          <StudiesRoom gameId="tide" room="study-book" onBack={() => {}} />
        );
        `;
      },
    }],
    build: { write: false, cssCodeSplit: false, rolldownOptions: { input: entry, output: { codeSplitting: false } } },
  });
  if (Array.isArray(built) || !('output' in built)) throw new Error('Expected one browser bundle.');
  const js = built.output.find((file) => file.type === 'chunk');
  const css = built.output.find((file) => file.type === 'asset' && file.fileName.endsWith('.css'));
  if (!js || css?.type !== 'asset') throw new Error('Expected browser JavaScript and CSS.');

  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? [
    chromium.executablePath(),
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ].find((path) => existsSync(path));
  const browser = await chromium.launch({ executablePath });
  try {
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const input = world(2000);
    await phone.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== 'http://book.test') return route.abort();
      if (url.pathname === '/api/games/tide/study/book') {
        return route.fulfill({ json: { success: true, data: study(input, url.searchParams) } });
      }
      if (/^\/floor\/fonts\/[\w-]+\.woff2$/.test(url.pathname)) {
        return route.fulfill({ path: resolve('public' + url.pathname), contentType: 'font/woff2' });
      }
      if (url.pathname !== '/') return route.abort();
      return route.fulfill({ contentType: 'text/html', body: `
        <!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
        <div id="root" data-floor-theme="universal" style="height:100dvh"></div>
      ` });
    });
    await phone.goto('http://book.test/?g=tide&at=study-book');
    await phone.addStyleTag({ content: String(css.source) });
    const pageError = phone.waitForEvent('pageerror').then((error) => { throw error; });
    await phone.addScriptTag({ type: 'module', content: js.code });
    const room = phone.getByRole('main');
    const contents = room.getByRole('navigation', { name: 'Table of contents' });
    const chapter = contents.getByRole('link', { name: 'What always holds' });
    await Promise.race([chapter.waitFor(), pageError]);
    await phone.evaluate(() => document.fonts.ready.then(() => undefined));
    expect(await room.evaluate((el) => el.scrollWidth)).toBe(390);
    expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    expect(await contents.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');

    for (const target of [
      room.getByRole('link', { name: 'Studies', exact: true }),
      room.getByRole('combobox', { name: 'Read' }),
      room.getByRole('button', { name: 'Save as a file' }),
      room.getByRole('button', { name: 'Print' }),
      contents.getByRole('link', { name: 'What was decided' }),
      chapter,
    ]) {
      await phone.keyboard.press('Tab');
      expect(await target.evaluate((el) => el === document.activeElement)).toBe(true);
    }
    expect(await chapter.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
    await phone.keyboard.press('Enter');
    const heading = room.getByRole('heading', { name: 'What always holds' });
    expect(await heading.evaluate((el) => el === document.activeElement)).toBe(true);
    const sticky = await contents.boundingBox();
    const destination = await heading.boundingBox();
    expect(sticky?.y).toBe(0);
    expect(destination!.y).toBeGreaterThanOrEqual(sticky!.height);
    await phone.keyboard.press('Tab');
    const door = room.getByRole('link', { name: 'Rule 0', exact: true }).first();
    expect(await door.evaluate((el) => el === document.activeElement)).toBe(true);
    await phone.keyboard.press('Enter');
    expect(new URL(phone.url()).searchParams.get('at')).toBe('design-rules');
    const last = room.getByRole('heading', { name: 'Rule 1999', exact: true });
    expect(await last.count()).toBe(1);

    await phone.emulateMedia({ media: 'print' });
    expect(await room.getByRole('navigation', { name: 'Studies navigation' }).count()).toBe(0);
    expect(await contents.count()).toBe(0);
    expect(await last.isVisible()).toBe(true);
  } finally {
    await browser.close();
  }
});
