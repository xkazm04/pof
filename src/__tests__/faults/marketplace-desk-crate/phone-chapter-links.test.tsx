import { resolve } from 'node:path';
import { act } from 'react';
import { createServer, type ViteDevServer } from 'vite';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { SPLIT_SCRIPT } from '../../../../apps/marketplace/src/crate/deviceSplit';

let server: ViteDevServer | undefined;
let root: Root | undefined;
let container: HTMLDivElement | undefined;

afterEach(async () => {
  act(() => root?.unmount());
  container?.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  history.replaceState(null, '', '/');
  await server?.close();
});

async function openCrateLinkOnPhone(hash: string) {
  const followRedirect = vi.fn((url: string) => history.replaceState(null, '', url));
  const canvas = { getContext: () => null };
  const runSplit = new Function('location', 'matchMedia', 'document', 'URLSearchParams', 'window', SPLIT_SCRIPT);
  runSplit(
    { search: '', hash, replace: followRedirect },
    () => ({ matches: true }),
    { createElement: () => canvas },
    URLSearchParams,
    {},
  );
  expect(location.pathname).toMatch(/\/phone\/?$/);

  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', (media: string) => Object.assign(new EventTarget(), {
    media,
    matches: media.includes('reduced-motion') || media.includes('aspect-ratio'),
  }));
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  // jsdom has no SVG path geometry. Ink uses this path to position the cat.
  const path = {
    getTotalLength() { return 100; },
    getPointAtLength() { return { x: 0, y: 0 }; },
  };
  Object.assign(SVGElement.prototype, path);

  server = await createServer({
    configFile: resolve('apps/marketplace/vitest.config.ts'),
    server: { middlewareMode: true, ws: false, watch: null },
  });
  const { InkPage } = await server.ssrLoadModule('/src/ink/InkPage.tsx');
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
  act(() => root!.render(<InkPage frameworks={['Decision story', 'Web action']} />));

  return container.querySelector('article:not([hidden])');
}

it('opens the Boss blueprint when a numbered Crate boss link is followed on a phone', async () => {
  const scene = await openCrateLinkOnPhone('#boss3');
  expect(scene?.querySelector('h2')?.textContent).toMatch(/\bboss\b/i);
});

it('opens the browser release scene when the Crate Ship link is followed on a phone', async () => {
  const scene = await openCrateLinkOnPhone('#c5');
  const copy = Array.from(scene?.querySelectorAll('li') ?? [], (item) => item.textContent).join(' ');
  expect(copy).toMatch(/\bbrowser\b|\bweb\b/i);
});



