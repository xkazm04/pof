import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import AudioPage from '@/components/floor/l2/audio';
import type { DeskContext } from '@/components/floor/l2/L2Page';
import { AudioSchema } from '@/lib/floor/model/l2/audio';

afterEach(cleanup);

it('does not present a measured subset as the total length of a sound record', () => {
  const item = AudioSchema.parse({
    kind: 'audio',
    title: 'Harbor ambience',
    l1: { node: 'sounds', id: 'harbor' },
    collection: { id: 'sounds', label: 'Sounds', count: 1 },
    takes: [
      { id: 'waves', name: 'Waves', path: 'audio/waves.ogg', bytes: 32000, durationS: 12 },
      { id: 'wind', name: 'Wind', path: 'audio/wind.ogg', bytes: 45000, unmeasured: true },
    ],
  });
  const ctx: DeskContext = {
    source: {} as DeskContext['source'],
    gameId: 'mine', room: 'sounds', page: { gameId: 'mine', key: 'harbor', item },
    dir: null, media: (path) => '/' + path,
    open: vi.fn(), dialog: vi.fn(), sources: vi.fn(), close: vi.fn(),
  };
  render(<AudioPage ctx={ctx} item={item} />);

  expect(screen.queryAllByText('Waves').length).toBeGreaterThan(0);
  expect(screen.queryAllByText('Wind').length).toBeGreaterThan(0);
  const total = screen.queryByText(/^length in all$/i)?.parentElement?.textContent ?? '';
  expect(total).not.toMatch(/^12\s*s\s*length in all$/i);
});
