// @vitest-environment node
/**
 * A fault inside a handler is one line in the server's log and a 500 in the usual envelope. The owner rarely still has
 * the page open that a failed read belonged to, so an answer without a line leaves nothing to find it by. Every handler is
 * read from disk and called with a request and a database that both throw: a new one that keeps its fault to itself, or
 * lets it past the envelope, fails here. The way to pass is `withRoute`, `apiFault` or `serveFloor`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { logger } from '@/lib/logger';

const { FAULT } = vi.hoisted(() => ({ FAULT: 'planted: this cannot be read' }));
vi.mock('@/lib/db', async (real) => ({ ...(await real<typeof import('@/lib/db')>()), getDb: () => { throw new Error(FAULT); } }));

const broken = new Proxy({}, { get: () => { throw new Error(FAULT); } });
const IDS = { gameId: 'gtai', runId: 'x', seatId: 'x', id: 'x', graphId: 'x', jobId: 'x', room: 'x', kind: 'x', key: 'x', study: 'balance', path: ['x'] };
/** Handlers that ask neither the request nor the database: their address is what cannot be read. */
const ADDRESS_ONLY = ['GET games/[gameId]/quests', 'GET games/[gameId]/where', 'GET story/walk/[jobId]'];

const handlers = globSync('src/app/api/**/route.ts').map((f) => f.replaceAll('\\', '/')).flatMap((file) =>
  [...readFileSync(file, 'utf8').matchAll(/^export (?:const|async function|function) (GET|POST|PUT|PATCH|DELETE)\b/gm)]
    .map((m) => ({ verb: m[1], file, name: `${m[1]} ${file.slice('src/app/api/'.length, -'/route.ts'.length)}` })));

type Handler = (req: unknown, ctx: { params: Promise<unknown> }) => Promise<Response>;
afterEach(() => vi.restoreAllMocks());

describe('a fault in a handler', () => {
  it('finds the handlers', () => {
    expect(handlers.length).toBeGreaterThan(80);
    expect(ADDRESS_ONLY.filter((name) => !handlers.some((h) => h.name === name))).toEqual([]);
  });

  it.each(handlers)('$name answers 500 and leaves a line in the log', async ({ verb, file, name }) => {
    const said = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    const mod = (await import(/* @vite-ignore */ path.resolve(file))) as Record<string, Handler>;
    const params = ADDRESS_ONLY.includes(name) ? Promise.reject(new Error(FAULT)) : Promise.resolve(IDS);
    const res = await mod[verb](broken, { params });
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ success: false, error: expect.any(String) });
    expect(said.mock.calls.flat().join(' ')).toContain(FAULT);
  });
});
