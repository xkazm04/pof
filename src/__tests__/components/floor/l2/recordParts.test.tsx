/** Shared parts of the record pages: the scroll box, an enemy's thumbnails and the combat sheet of a unit. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { ScrollBox } from '@/components/floor/l2/ScrollBox';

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
