// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { realGame, shelfFrameworks, shelfGenres, storeGames } from '@m/shelf/data';
import { Store } from '@m/shelf/preview/store/Store';
import { ShelfRuntime } from '@m/shelf/runtime/ShelfRuntime';

vi.mock('next/navigation', () => ({ usePathname: () => '/preview/browse/', useRouter: () => ({}) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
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
