/** Shared parts of the record pages: the scroll box, an enemy's thumbnails and the combat sheet of a unit. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { fixtureSource } from '@/components/floor/data/floorSource';
import type { DeskContext } from '@/components/floor/l2/L2Page';
import { ScrollBox } from '@/components/floor/l2/ScrollBox';
import EnemyPage from '@/components/floor/l2/enemy';
import type { EnemyItem } from '@/lib/floor/model/l2/enemy';

afterEach(cleanup);
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const motion = (reduced: boolean) => vi.stubGlobal('matchMedia', () => ({ matches: reduced, addEventListener() {}, removeEventListener() {} }));

describe('the "More" button of a scroll box', () => {
  it('scrolls without motion for someone who asked for none', () => {
    let measure = () => {};
    vi.stubGlobal('ResizeObserver', class { constructor(f: () => void) { measure = f; } observe() {} disconnect() {} });
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(500);
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(100);
    const press = (reduced: boolean) => {
      motion(reduced);
      const { container } = render(<ScrollBox name="The notes">Text</ScrollBox>);
      act(() => measure());
      const scrollBy = vi.fn();
      (container.querySelector('[role="region"]') as HTMLElement).scrollBy = scrollBy;
      fireEvent.click(container.querySelector('button') as HTMLElement);
      cleanup();
      return (scrollBy.mock.calls[0]?.[0] as ScrollToOptions).behavior;
    };
    expect([press(false), press(true)]).toEqual(['smooth', 'auto']);
  });
});

const ctx = (item: object, key = 'e') => ({ source: fixtureSource, gameId: 'g', room: 'r', page: { gameId: 'g', key, item } as DeskContext['page'], dir: null, media: (p: string, o?: { w?: number }) => `/m/${p}${o?.w ? `?w=${o.w}` : ''}`, open: vi.fn(), dialog: vi.fn(), sources: vi.fn(), close: vi.fn() }) as unknown as DeskContext;

describe('the pictures of an enemy', () => {
  it('are small files under names of their own', () => {
    motion(false);
    const shot = (name: string) => ({ type: 'image', label: name, path: `${name}.png`, from: `game/${name}.png`, bytes: 10, w: 900, h: 900 });
    const item = { kind: 'enemy', l1: { node: 'r', id: 'e', name: 'Grunt' }, title: 'Grunt', attacks: [], figures: [], media: [shot('front'), shot('side'), shot('back')] } as unknown as EnemyItem;
    const { container } = render(<EnemyPage ctx={ctx(item)} item={item} />);
    const thumbs = [...container.querySelectorAll('button[aria-pressed]')].filter((b) => b.querySelector('img'));
    expect(thumbs.map((b) => b.getAttribute('aria-label'))).toEqual(['Show Front', 'Show Side', 'Show Back']);
    expect(thumbs.map((b) => b.querySelector('img')?.getAttribute('src'))).toEqual(['front', 'side', 'back'].map((n) => `/m/${n}.png?w=120`));
  });
});
