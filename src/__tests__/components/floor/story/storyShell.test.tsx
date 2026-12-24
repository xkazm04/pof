/** The Story map inside the Floor Plan: its own layer, its name in the breadcrumb, the title and the footer. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import FloorApp from '@/components/floor/FloorApp';
import { fixtureSource } from '@/components/floor/data/floorSource';
import { forgetStoryViews } from '@/components/floor/story/session';
import { ok } from '@/types/result';
import { bigStory } from './bigStory';

let asked: string[] = [];
beforeEach(() => {
  asked = [];
  vi.stubGlobal('fetch', vi.fn((url: string) => { asked.push(String(url)); return Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({ success: false, error: 'offline' }) }); }));
  vi.spyOn(fixtureSource, 'story').mockResolvedValue(ok(bigStory(60, 'rtai')));
});
afterEach(() => { cleanup(); forgetStoryViews(); vi.restoreAllMocks(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });

const crumbs = (c: Element) => c.querySelector('nav[aria-label="Breadcrumb"]')?.textContent ?? '';
const foot = (c: Element) => c.querySelector('[data-role="app-footer"]')?.textContent ?? '';

describe('the Story map on the Floor Plan', () => {
  it('is named by the breadcrumb, the page title and the footer, and a chosen quest is no record page', async () => {
    window.history.replaceState(null, '', '/?g=rtai&sample=1&at=story-map/quest:main-1');
    const { container: c } = render(<FloorApp gameId="rtai" title="RTAI" />);
    await waitFor(() => expect(c.querySelector('[data-role="story-quest"]')).not.toBeNull(), { timeout: 10000 });
    expect(crumbs(c)).toContain('Story map');
    expect(document.title).toContain('Story map');
    expect(foot(c)).toContain('Story map');
    expect(foot(c)).toContain('Clear selection');
    expect(c.querySelector('[data-testid="floor-l2"]')).toBeNull();
    expect(asked.some((u) => /\/floor\/(l1|l2)\/(story-map|quest)\//.test(u))).toBe(false);
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })); });
    await waitFor(() => expect(foot(c)).toContain('Floor Plan'));
    expect(new URLSearchParams(window.location.search).get('at')).toBe('story-map');
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })); });
    await waitFor(() => expect(new URLSearchParams(window.location.search).get('at')).toBeNull());
  });
});
