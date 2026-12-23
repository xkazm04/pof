// @vitest-environment jsdom
// A page that breaks still speaks: both error pages say so in plain words, offer another try and lead home.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@m/fonts', () => ({ fontVariables: 'fonts' }));

const pages = import.meta.glob<{ default: React.ComponentType<{ error: unknown; retry: () => void }> }>(['../app/error.tsx', '../app/global-error.tsx']);
const load = async (name: string) => {
  const page = pages[`../app/${name}.tsx`];
  expect(page, `app/${name}.tsx`).toBeDefined();
  return (await page!()).default;
};

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

describe('error pages', () => {
  it('a broken page offers another try and the way home', async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const PageError = await load('error');
    const retry = vi.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => root!.render(<PageError error={new Error('secret detail')} retry={retry} />));
    expect(host.querySelector('[role="alert"]')?.textContent).toMatch(/stopped working/);
    expect(host.textContent).not.toContain('secret detail');
    expect(host.querySelector('a')?.getAttribute('href')).toBe('/');
    act(() => host.querySelector('button')!.click());
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('a broken layout brings its own document', async () => {
    const GlobalError = await load('global-error');
    const html = renderToStaticMarkup(<GlobalError error={null} retry={() => {}} />);
    expect(html).toMatch(/^<html lang="en"/);
    expect(html).toContain('Try again');
    expect(html).toContain('href="/"');
  });
});
