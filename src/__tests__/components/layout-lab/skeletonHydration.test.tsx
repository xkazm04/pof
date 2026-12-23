/**
 * The server cannot know that a reader asked for less motion. A loading page whose markup depends on it is drawn one
 * way by the server and another way by the browser, and React reports a mismatch on every load: the stylesheet decides.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { hydrateRoot } from 'react-dom/client';

const motion = vi.hoisted(() => ({ reduce: false }));
vi.mock('framer-motion', async (original) => ({ ...(await original<typeof import('framer-motion')>()), useReducedMotion: () => motion.reduce }));
vi.mock('@/components/layout-lab/LayoutLab', () => ({ LayoutLab: () => <div /> }));
vi.mock('@/hooks/usePofBridge', () => ({ usePofBridge: () => {} }));

import { NewHome } from '@/components/layout-lab/NewHome';
import { AssetGallery } from '@/components/studio-3d/AssetGallery';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); motion.reduce = false; document.body.innerHTML = ''; });

describe('a page the server draws for a reader who asked for less motion', () => {
  it.each([['the lab', <NewHome key="lab" />], ['the 3D gallery', <AssetGallery key="3d" activeUrl={null} onPick={() => {}} />]])('%s starts without a mismatch', async (_name, page) => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const host = document.body.appendChild(document.createElement('div'));
    host.innerHTML = renderToString(page);
    expect(host.querySelectorAll('[data-testid="lab-skeleton"]').length).toBeGreaterThan(0);
    motion.reduce = true;
    const root = await act(async () => hydrateRoot(host, page));
    const said = errors.mock.calls.map((c) => String(c[0])).filter((s) => /hydrat/i.test(s));
    act(() => root.unmount());
    expect(said).toEqual([]);
  });
});
