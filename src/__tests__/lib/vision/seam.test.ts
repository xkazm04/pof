import { expect, it, vi } from 'vitest';

const recognize = vi.hoisted(() => vi.fn(async (_req: unknown, _opts: { providers?: unknown[] }) => ({ text: 'a wall', model: 'm', attribution: 'a', fellBackFrom: [] })));
vi.mock('@/lib/vision/router', () => ({ recognize }));
vi.mock('@/lib/vision/providers', () => ({ defaultProviders: () => ['the defaults'] }));
import { makeRoutedVision, makeRoutedVisionText } from '@/lib/vision/seam';

it('options passed through with no providers in them keep the default providers', async () => {
  await makeRoutedVision({ providers: undefined })([], 'what is this');
  expect(recognize.mock.calls[0][1].providers).toEqual(['the defaults']);
  expect(await makeRoutedVisionText({ providers: [] })([], 'what is this')).toBe('a wall');
  expect(recognize.mock.calls[1][1].providers).toEqual([]);
});
