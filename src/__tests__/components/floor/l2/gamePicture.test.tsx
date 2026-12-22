/** A picture file that does not load says so, on every record page, instead of the browser's broken mark. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { fixtureSource } from '@/components/floor/data/floorSource';
import type { DeskContext } from '@/components/floor/l2/L2Page';
import { Asset, Still } from '@/components/floor/l2/MediaView';
import { AchievementPage } from '@/components/floor/l2/StoryPagesAchievement';
import EncounterPage from '@/components/floor/l2/encounter';
import { Face } from '@/components/floor/l2/parts';
import { Blocks } from '@/components/floor/l2/pipeline/Blocks';
import type { EncounterItem } from '@/lib/floor/model/l2/encounter';
import type { MediaItem } from '@/lib/floor/types';

afterEach(cleanup);
beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} })); });
afterEach(() => vi.unstubAllGlobals());

const ctx = (item: object = {}) => ({ source: fixtureSource, gameId: 'g', room: 'r', page: { gameId: 'g', key: 'a', item } as DeskContext['page'], dir: null, media: (p: string) => `/m/${p}`, open: vi.fn(), dialog: vi.fn(), sources: vi.fn(), close: vi.fn() }) as unknown as DeskContext;
const m = { type: 'image', label: 'Rivet, front', path: 'a.png', from: 'game/a.png', bytes: 10, w: 20, h: 20 } as MediaItem;
const base = { l1: { node: 'r', id: 'a', name: 'A' }, title: 'Yard', steps: [], sources: [] };
/** Draws it, fails its picture, and gives the text and the parts left. */
const lost = (el: ReactElement) => {
  const { container } = render(el);
  const img = container.querySelector('img');
  if (!img) throw new Error('no picture drawn');
  fireEvent.error(img);
  return container;
};
const SAID = 'The picture could not be read';

describe('a picture that does not load', () => {
  it('is named in words where a stage, a record or a step shows it large', () => {
    const yard = { ...base, kind: 'encounter', picture: { url: '/api/visual-gen/icon/x.png' } } as unknown as EncounterItem;
    const first = { ...base, kind: 'achievement', record: { id: 'a', image: 'i.png' } } as unknown as Parameters<typeof AchievementPage>[0]['item'];
    for (const el of [
      <Asset key="s" ctx={ctx()} m={m} w={420} />,
      <EncounterPage key="e" ctx={ctx(yard)} item={yard} />,
      <AchievementPage key="a" ctx={ctx(first)} item={first} />,
      <Blocks key="b" blocks={[{ t: 'picture', url: '/api/visual-gen/icon/x.png', caption: 'A picture' }]} />,
    ]) {
      const c = lost(el);
      expect(c.querySelector('img')).toBeNull();
      expect(c.textContent).toContain(SAID);
      cleanup();
    }
  });
  it('is a quiet mark with its name in a thumbnail, and nothing at all to a screen reader beside a name', () => {
    const thumb = lost(<Still ctx={ctx()} m={m} w={120} />);
    expect(thumb.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe(`Rivet, front. ${SAID}`);
    expect(thumb.textContent).toBe('');
    cleanup();
    const face = lost(<Face src="/m/x.png" className="face" />);
    expect(face.querySelector('img')).toBeNull();
    expect(face.querySelector('.face')?.getAttribute('aria-hidden')).toBe('true');
  });
  it('is tried again when another file takes its place', () => {
    const { container, rerender } = render(<Still ctx={ctx()} m={m} />);
    fireEvent.error(container.querySelector('img') as HTMLElement);
    rerender(<Still ctx={ctx()} m={{ ...m, path: 'b.png' }} />);
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/m/b.png');
  });
});
