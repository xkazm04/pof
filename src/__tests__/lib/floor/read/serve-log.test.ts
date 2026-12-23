/** A Floor Plan read that fails on the server says so in the server's log, not only in the answer nobody may see. */
import { beforeEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { failed, found, serveFloor } from '@/lib/floor/read/serve';
import { logger } from '@/lib/logger';

const error = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
beforeEach(() => { error.mockClear(); });
const said = () => error.mock.calls.map((c) => c.join(' '));
const Model = z.object({ n: z.number() });

it('names the read and the game when a builder throws or its model breaks the contract', async () => {
  const thrown = await serveFloor('pof', 'hall', Model, () => { throw new Error('disk I/O error'); });
  expect(thrown.status).toBe(500);
  const wrong = await serveFloor('pof', 'plan', Model, () => found({ n: 'three' } as unknown as { n: number }));
  expect(wrong.status).toBe(500);
  expect(said()).toEqual([expect.stringMatching(/hall.*pof.*disk I\/O error/), expect.stringMatching(/plan.*pof.*n: /)]);
});

it('says nothing about an answer that is simply no', async () => {
  expect((await serveFloor('pof', 'room', Model, () => failed('no such room', 404))).status).toBe(404);
  expect((await serveFloor('pof', 'room', Model, () => found<{ n: number }>(null))).status).toBe(404);
  expect(said()).toEqual([]);
});
