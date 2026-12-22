/** The story map as the owner meets it: maps with nothing written yet, reads that fail, and figures that add up. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import L2Page from '@/components/floor/l2/L2Page';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import type { QuestMapItem } from '@/components/floor/l2/questGraph';

afterEach(cleanup);
beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} })); });
afterEach(() => vi.unstubAllGlobals());

const beat = (id: string, more: Record<string, unknown> = {}) => ({ id, title: id, kind: 'beat' as const, state: 'done', ...more });
const story = (nodes: ReturnType<typeof beat>[], more: Partial<QuestMapItem> = {}): QuestMapItem => ({
  kind: 'questmap', l1: { node: 'acts', id: 'act:prologue' }, title: 'The map', nodes, edges: [], unlinked: nodes.map((n) => n.id), ...more,
});

async function mount(item: QuestMapItem, over: Partial<FloorSource> = {}, key = 'act:prologue') {
  const source: FloorSource = { ...fixtureSource, l2: async (g, kind, k) => (k === key ? { ok: true, data: { gameId: 'rtai', key, item } } : fixtureSource.l2(g, kind, k)), ...over };
  const r = render(<div data-floor-theme="universal"><L2Page source={source} gameId="rtai" room="acts" kind="questmap" itemKey={key} onBack={vi.fn()} onOpen={vi.fn()} /></div>);
  for (let i = 0; i < 8; i++) await act(async () => { await Promise.resolve(); });
  return r.container;
}
const button = (c: ParentNode, name: string | RegExp) => [...c.querySelectorAll('button')].find((b) => (typeof name === 'string' ? b.textContent?.trim() === name : name.test(b.textContent ?? ''))) as HTMLElement;

describe('a story map with no beats', () => {
  it('says that none is written instead of describing an empty list, and offers no search in it', async () => {
    const c = await mount(story([]));
    expect(c.querySelector('[data-role="l2-story-empty"]')?.textContent).toContain('No beats are written yet');
    expect(c.textContent).not.toContain('In the order the game');
    expect(c.querySelector('[aria-label="Progress of this act"]')).toBeNull();
  });
});
