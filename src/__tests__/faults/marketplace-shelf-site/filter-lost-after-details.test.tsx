import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import path from 'node:path';
import { createServer } from 'vite';

const marketplace = path.resolve('apps/marketplace');
let server: Awaited<ReturnType<typeof createServer>> | undefined;
afterEach(async () => {
  cleanup();

  vi.unstubAllGlobals();
  await server?.close();
});

const nextFrame = () => act(async () => {
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
});

it('keeps the chosen length on reload after the visitor opens and closes game details', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  });
  // jsdom does not implement dialog opening and closing.
  const dialog = HTMLDialogElement.prototype;
  const originalDialogMethods = Object.getOwnPropertyDescriptors(dialog);
  onTestFinished(() => {
    for (const name of ['showModal', 'close'] as const) {
      const original = originalDialogMethods[name];
      if (original) Object.defineProperty(dialog, name, original);
      else Reflect.deleteProperty(dialog, name);
    }
  });
  const showModal = function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
  const close = function (this: HTMLDialogElement) { this.removeAttribute('open'); };
  Object.defineProperties(dialog, {
    showModal: { configurable: true, value: showModal },
    close: { configurable: true, value: close },
  });
  window.history.replaceState(null, '', '/preview/browse/');

  server = await createServer({
    root: marketplace,
    configFile: path.join(marketplace, 'vitest.config.ts'),
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
    oxc: { jsx: { runtime: 'automatic' } },
    resolve: { alias: [{ find: /^next\/navigation$/, replacement: 'test-router' }] },
    plugins: [{
      name: 'test-router',
      enforce: 'pre',
      resolveId: (id) => id === 'test-router' ? '\0test-router' : undefined,
      load: (id) => id === '\0test-router'
        ? "export const usePathname = () => '/preview/browse/'; export const useRouter = () => ({});"
        : undefined,
    }],
  });
  const { realGame, shelfFrameworks, shelfGenres, storeGames } = await server.ssrLoadModule('/src/shelf/data.ts') as typeof import('../../../../apps/marketplace/src/shelf/data');
  const { Store } = await server.ssrLoadModule('/src/shelf/preview/store/Store.tsx') as typeof import('../../../../apps/marketplace/src/shelf/preview/store/Store');
  const { ShelfRuntime } = await server.ssrLoadModule('/src/shelf/runtime/ShelfRuntime.tsx') as typeof import('../../../../apps/marketplace/src/shelf/runtime/ShelfRuntime');
  const catalog = { frameworks: shelfFrameworks(), genres: shelfGenres() };
  const games = storeGames();
  const real = realGame();
  const panels = catalog.frameworks.map(({ name }) => ({ name, line: '', src: '/panel.webp', srcSet: '' }));
  const page = (
    <ShelfRuntime stage="C" view="home" catalog={catalog} games={games} real={real}>
      <Store panels={[panels[0]!, panels[1]!]} />
    </ShelfRuntime>
  );
  const firstVisit = render(page);
  await nextFrame();

  const length = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Length' });
  fireEvent.change(length, { target: { value: 'short' } });
  const result = within(screen.getByRole('region', { name: 'Games' }))
    .getAllByRole('button')
    .find((button) => games.some((game) => button.textContent?.includes(game.title)));
  expect(result).toBeDefined();
  fireEvent.click(result!);
  const details = screen.getByRole('dialog');

  // Leave the details open long enough for the store's delayed address update.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 450));
  });
  fireEvent.click(within(details).getByRole('button', { name: 'Close window' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(length.value).toBe('short');

  firstVisit.unmount();
  render(page);
  await nextFrame();
  expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'Length' }).value).toBe('short');
});
