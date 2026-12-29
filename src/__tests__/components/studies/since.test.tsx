import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import Page from '@/components/studies/since/Page';
import { StudiesRoom } from '@/components/studies/StudiesRoom';
import type { Change, Since } from '@/lib/studies/since/changes';

const from = '2026-12-24T00:00:00.000Z', to = '2026-12-29T12:00:00.000Z';
const empty: Since = {
  from, to, counts: { added: 0, changed: 0, decided: 0, removed: 0, other: 0 },
  groups: [], who: [], touched: [],
};
const change: Change = {
  how: 'changed', at: from, who: 'Ada', name: 'Lantern', says: 'Lantern was changed.',
  node: 'record:lantern', href: '/?g=game&at=items',
};
const answer: Since = {
  ...empty, counts: { ...empty.counts, changed: 1 }, groups: [{ id: 'items', title: 'Items', changes: [change] }],
  who: [{ who: 'Ada', count: 1 }],
  touched: [{ node: 'record:map', name: 'Map', href: '/?g=game&at=maps', because: [
    { node: 'record:lantern', name: 'Lantern', why: 'Uses its light' },
  ] }],
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('shows the empty answer with its UTC cutoff and offers more time', () => {
  const ask = vi.fn();
  render(<Page gameId="g" data={empty} busy={false} query={new URLSearchParams()} ask={ask} />);
  expect(screen.getByRole('status').textContent).toContain('Nothing changed since 2026-12-24 at 00:00 UTC');
  expect((screen.getByRole('combobox', { name: 'Time period' }) as HTMLSelectElement).value).toBe('7d');
  fireEvent.click(screen.getByRole('button', { name: 'Look further back' }));
  expect(ask).toHaveBeenCalledWith({ since: '7d' });
});

it('uses data while busy, sends date and person queries, and renders node doors and reasons', () => {
  const ask = vi.fn();
  const props = { gameId: 'g', data: answer, query: new URLSearchParams({ since: '2026-12-24', who: 'Ada' }), ask };
  const { rerender } = render(<Page {...props} busy />);
  expect(screen.getByRole('status').textContent).toContain('Reading changes');
  expect(screen.getByText('Lantern was changed.').closest('[aria-busy]')?.getAttribute('aria-busy')).toBe('true');
  rerender(<Page {...props} busy={false} />);
  expect(screen.queryByRole('status')).toBeNull();

  const items = screen.getByRole('region', { name: 'Items' });
  const door = within(items).getByRole('link', { name: 'Lantern' });
  expect(door.getAttribute('href')).toContain('at=items');
  door.focus();
  expect(document.activeElement).toBe(door);
  expect(within(items).getByText('Changed')).toBeTruthy();
  expect(within(items).getByText('~').getAttribute('aria-hidden')).toBe('true');
  const touched = screen.getByRole('region', { name: 'Look at these again' });
  expect(within(touched).getByRole('link', { name: 'Map' }).getAttribute('href')).toContain('at=maps');
  expect(within(touched).getByRole('link', { name: 'Lantern' })).toBeTruthy();
  expect(within(touched).getByText(/Uses its light/)).toBeTruthy();
  expect(within(screen.getByLabelText('Change counts')).getByText('Changed').nextElementSibling?.textContent).toBe('1');

  const who = screen.getByRole('combobox', { name: 'Who' });
  expect((who as HTMLSelectElement).value).toBe('Ada');
  fireEvent.change(who, { target: { value: '' } });
  expect(ask).toHaveBeenLastCalledWith({ who: null });
  const period = screen.getByRole('combobox', { name: 'Time period' });
  for (const value of ['1d', '7d', '30d']) {
    fireEvent.change(period, { target: { value } });
    expect(ask).toHaveBeenLastCalledWith({ since: value });
  }
  const date = screen.getByLabelText('Since a date (UTC)');
  expect((date as HTMLInputElement).value).toBe('2026-12-24');
  fireEvent.change(date, { target: { value: '2026-12-20' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply date' }));
  expect(ask).toHaveBeenLastCalledWith({ since: '2026-12-20' });
});

it('folds a 2,000-row answer and lets the owner expose it with a focusable native button', () => {
  const changes = Array.from({ length: 2000 }, (_, i): Change => ({
    ...change, name: 'Lantern-' + i, says: 'Lantern-' + i + ' was changed.', href: undefined,
  }));
  render(<Page gameId="g" data={{ ...answer, groups: [{ id: 'items', title: 'Items', changes }] }} busy={false}
    query={new URLSearchParams()} ask={vi.fn()} />);
  const region = screen.getByRole('region', { name: 'Items' });
  expect(within(region).getAllByRole('listitem')).toHaveLength(20);
  expect(within(region).queryByRole('link')).toBeNull();
  const toggle = within(region).getByRole('button', { name: 'Show all (2000)' });
  toggle.focus();
  expect(document.activeElement).toBe(toggle);
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(toggle);
  expect(document.activeElement).toBe(toggle);
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  expect(region.querySelectorAll('li')).toHaveLength(2000);
  expect(within(region).getByText('Lantern-1999')).toBeTruthy();
  fireEvent.click(toggle);
  expect(region.querySelectorAll('li')).toHaveLength(20);
});

it('opens the actual since room and forwards a page request to the endpoint', async () => {
  const fetched = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ success: true, data: answer }), {
    headers: { 'content-type': 'application/json' },
  })));
  vi.stubGlobal('fetch', fetched);
  render(<StudiesRoom gameId="g" room="study-since" onBack={vi.fn()} />);
  expect(await screen.findByText('Lantern was changed.')).toBeTruthy();
  expect(fetched).toHaveBeenCalledWith('/api/games/g/study/since?', undefined);
  fireEvent.change(screen.getByRole('combobox', { name: 'Time period' }), { target: { value: '30d' } });
  expect(fetched).toHaveBeenLastCalledWith('/api/games/g/study/since?since=30d', undefined);
  await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
});

const browserPath = [
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE, chromium.executablePath(),
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((path) => path && existsSync(path));

it.skipIf(!browserPath)('fits 390 px and opens 2,000 rows with the keyboard in Chromium', async () => {
  const { build } = await import('vite');
  const changes = Array.from({ length: 2000 }, (_, i) => ({
    ...change, name: 'Lantern-' + i + '-'.repeat(80), says: 'Lantern-' + i + ' was changed.',
  }));
  const entry = 'since-browser.tsx';
  const built = await build({
    configFile: false,
    logLevel: 'error',
    oxc: { jsx: { runtime: 'automatic' } },
    resolve: { alias: [
      { find: '@/lib/api-utils', replacement: 'since-browser-api' },
      { find: '@', replacement: resolve('src') },
    ] },
    plugins: [{
      name: entry,
      resolveId: (id) => [entry, 'since-browser-api'].includes(id) ? '\0' + id : undefined,
      load(id) {
        if (id === '\0since-browser-api') return 'export function tryApiFetch() { throw new Error("Unexpected request"); }';
        if (id !== '\0' + entry) return;
        return `
          import { createRoot } from 'react-dom/client';
          import Page from '@/components/studies/since/Page';
          import styles from '@/components/floor/shared/Page.module.css';
          const data = ${JSON.stringify({ ...answer, groups: [{ id: 'items', title: 'Items', changes }] })};
          createRoot(document.getElementById('root')).render(
            <main className={styles.room}><div className={styles.page}>
              <Page gameId="game" busy={false} query={new URLSearchParams()} ask={() => {}} data={data} />
            </div></main>
          );
        `;
      },
    }],
    build: { write: false, cssCodeSplit: false, rolldownOptions: { input: entry } },
  });
  if (Array.isArray(built) || !('output' in built)) throw new Error('Expected one browser bundle.');
  const js = built.output.find((file) => file.type === 'chunk');
  const css = built.output.find((file) => file.type === 'asset' && file.fileName.endsWith('.css'));
  if (!js || css?.type !== 'asset') throw new Error('Expected browser JavaScript and CSS.');

  const browser = await chromium.launch({ executablePath: browserPath });
  try {
    const phone = await browser.newPage({ viewport: { width: 390, height: 800 } });
    await phone.route('**/*', (route) => route.request().url() !== 'http://since.test/' ? route.abort() : route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div>',
    }));
    await phone.goto('http://since.test/');
    await phone.addStyleTag({ content: ':root{--accent-2:blue;--line:gray;--font-ui:sans-serif}' + String(css.source) });
    const browserError = phone.waitForEvent('pageerror').then((error) => { throw error; });
    await phone.addScriptTag({ type: 'module', content: js.code });
    const items = phone.getByRole('region', { name: 'Items' });
    const toggle = items.getByRole('button', { name: 'Show all (2000)' });
    await Promise.race([toggle.waitFor(), browserError]);
    expect(await items.locator('li').count()).toBe(20);
    const targets = [
      phone.getByRole('combobox', { name: 'Time period' }), phone.getByLabel('Since a date (UTC)'),
      phone.getByRole('button', { name: 'Apply date' }), phone.getByRole('combobox', { name: 'Who' }), toggle,
    ];
    // Chromium exposes the segments of the date input as separate tab stops.
    for (const target of targets) {
      for (let step = 0; step < 6; step++) {
        await phone.keyboard.press('Tab');
        if (await target.evaluate((element) => element.matches(':focus'))) break;
      }
      expect(await target.evaluate((element) => element.matches(':focus'))).toBe(true);
    }
    expect(await toggle.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe('solid');
    await phone.keyboard.press('Enter');
    await items.locator('li').nth(1999).waitFor({ state: 'attached' });
    expect(await items.locator('li').count()).toBe(2000);
    expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await phone.keyboard.press('Tab');
    expect(await items.getByRole('link').first().evaluate((element) => element.matches(':focus'))).toBe(true);
  } finally {
    await browser.close();
  }
});
