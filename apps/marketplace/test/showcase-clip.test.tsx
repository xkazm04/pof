// @vitest-environment jsdom
// The header clip's button says what the clip is doing: a phone that refuses to start it (Low Power Mode, data saver)
// leaves a "Play clip" button, not a "Pause clip" over a still picture.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getShowcase } from '@m/data/showcase';
import { Showcase } from '@m/shelf/showcase/Showcase';

vi.mock('@m/shelf/runtime/ShelfLink', () => ({
  ShelfLink: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

const s = getShowcase();
let root: Root | null = null;
const play = vi.fn<() => Promise<void>>();

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  HTMLMediaElement.prototype.play = play;
  HTMLMediaElement.prototype.pause = vi.fn();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  play.mockReset();
});

const mount = async () => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(<Showcase games={s.games} featured={s.featured} agent={s.agent} engine={s.engine} split={s.split} playable={[]} />);
  });
  return host.querySelector<HTMLButtonElement>('.sc-clipbtn')!;
};

describe('the clip button', () => {
  it('offers Play when the browser refuses to start the clip, and one press starts it', async () => {
    play.mockRejectedValueOnce(new DOMException('blocked', 'NotAllowedError'));
    const button = await mount();
    expect(button.textContent).toContain('Play clip');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    play.mockResolvedValue(undefined);
    await act(async () => button.click());
    expect(play).toHaveBeenCalledTimes(2);
    expect(button.textContent).toContain('Pause clip');
  });

  it('keeps Pause when a start was only cut short by moving to another game', async () => {
    play.mockRejectedValueOnce(new DOMException('interrupted', 'AbortError'));
    expect((await mount()).textContent).toContain('Pause clip');
  });
});
