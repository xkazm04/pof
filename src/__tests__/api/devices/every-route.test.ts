// @vitest-environment node
/**
 * Every route of `src/app/api`, by what another machine that was not approved may do with it. A new writing route has
 * no row here and fails; so does a new read that refuses such a device.
 */
import { describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { join, relative } from 'node:path';
import { NextRequest } from 'next/server';
import { config, proxy } from '@/proxy';
import { AT, PHONE, desk, params } from './fixtures';

vi.unmock('@/lib/devices/peer');

/** `owner`: the page token gate. `operator`: `requireOperator`. `desk`: this computer only. `question`: anyone may ask. */
const WRITES: Record<string, 'owner' | 'operator' | 'desk' | 'question'> = {
  'DELETE council/runs/[runId]': 'operator',
  'DELETE council/runs/[runId]/seats/[seatId]': 'operator',
  'POST council/runs/[runId]/seats/[seatId]': 'operator',
  'POST council/runs/[runId]/reveal': 'operator',
  'POST council/runs': 'operator',
  'POST copies': 'operator',
  'POST copies/restore': 'desk',
  'DELETE copies/restore': 'desk',
  'DELETE devices/[id]': 'desk',
  'POST devices/requests/[id]': 'desk',
  'POST devices/request': 'question',
  'POST devices/claim': 'question',
  'POST games': 'operator',
  'PATCH games': 'owner',
  'POST games/[gameId]/art': 'operator',
  'POST games/[gameId]/files/stamps': 'question',
  'POST games/[gameId]/quests/sync': 'operator',
  'POST games/[gameId]/status/actions': 'owner',
  'POST games/[gameId]/status/inbox/ack': 'operator',
  'POST games/[gameId]/status/write': 'operator',
  'POST games/[gameId]/studio/explorations': 'operator',
  'POST games/[gameId]/studio/explorations/[id]/rounds': 'operator',
  'POST games/[gameId]/studio/handoff': 'owner',
  'POST games/[gameId]/studio/requests': 'operator',
  'POST games/[gameId]/studio/submit': 'owner',
  'POST games/[gameId]/thoughts': 'owner',
  'POST games/[gameId]/thoughts/[id]/cancel': 'owner',
  'POST games/[gameId]/thoughts/[id]/resume': 'owner',
  'POST games/[gameId]/thoughts/[id]/review': 'owner',
  'POST games/[gameId]/voice/casting': 'operator',
  'POST games/[gameId]/voice/casting/request': 'owner',
  'POST games/[gameId]/voice/casting/submit': 'owner',
  'POST games/[gameId]/voice/export': 'operator',
  'POST games/[gameId]/voice/readback': 'operator',
  'POST games/[gameId]/voice/takes': 'operator',
  'POST games/[gameId]/voice/takes/verdict': 'owner',
  'POST games/[gameId]/voice/voices': 'operator',
  'POST games/[gameId]/voice/voices/cast': 'owner',
  'POST games/[gameId]/voice/voices/profile': 'owner',
  'DELETE story/graphs/[graphId]': 'operator',
  'POST story/graphs': 'operator',
  'DELETE story/walk/[jobId]': 'operator',
  'POST story/walk': 'operator',
};

/** Reads that another machine does not get: page tokens, what only an agent or the owner at the desk reads. */
const CLOSED_READS = [
  'devices',
  'games/[gameId]/decisions/gate',
  'games/[gameId]/status/gate',
  'games/[gameId]/voice/gate',
  'games/[gameId]/status/inbox',
  'games/[gameId]/thoughts/[id]',
  'copies/restore',
];

const API = join(process.cwd(), 'src', 'app', 'api');
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name === 'route.ts' ? [join(dir, e.name)] : []));
const ROUTES = files(API).map((file) => ({
  file: file.replace(/\\/g, '/'),
  name: relative(API, file).replace(/\\/g, '/').replace(/\/?route\.ts$/, ''),
  verbs: [...readFileSync(file, 'utf8').matchAll(/^export (?:const|async function|function) (GET|POST|PUT|PATCH|DELETE)\b/gm)].map((m) => m[1]),
}));
const each = (writes: boolean) => ROUTES.flatMap((r) => r.verbs.filter((v) => (v !== 'GET') === writes).map((v) => ({ key: `${v} ${r.name}`, verb: v, ...r })));

const IDS = { gameId: 'gtai', runId: 'x', seatId: 'x', id: 'x', graphId: 'x', jobId: 'x' };
type Handler = (r: NextRequest, ctx: unknown) => Promise<Response>;

async function call(route: { file: string; name: string; verb: string }, headers: Record<string, string>, ids: object = IDS): Promise<number> {
  const mod = (await import(/* @vite-ignore */ route.file)) as Record<string, Handler>;
  const req = new NextRequest(`${AT}/api/${route.name}`, { method: route.verb, headers, ...(route.verb === 'GET' || route.verb === 'DELETE' ? {} : { body: '[]' }) });
  const res = await mod[route.verb](req, params({ ...ids }));
  return res.status;
}

/** Everything a forger can write, and a page token that was copied from the desk. */
const forged = () => ({ ...PHONE, origin: AT, 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'x-poof-gate': desk()['x-poof-gate'], 'x-voice-gate': desk()['x-poof-gate'] });

describe('every route, from another machine that was not approved', () => {
  it('names every writing route and its rule', () => {
    expect(each(true).map((r) => r.key).filter((k) => !WRITES[k])).toEqual([]);
    expect(Object.keys(WRITES).filter((k) => !each(true).some((r) => r.key === k))).toEqual([]);
  });

  /** A guard answers before anything is read, stored or started; the body is no object, so nothing could be anyway. */
  it.each(each(true))('$key is refused, unless it only asks a question', async (route) => {
    const status = await call(route, forged());
    if (WRITES[route.key] === 'question') expect(status).toBe(400);
    else expect(status).toBe(403);
  });

  it.each(each(false))('$key is read, unless it is listed as closed', async (route) => {
    // An unknown game and unknown ids: a read gets as far as "not found" without touching a real folder or provider.
    const gate = route.name.endsWith('/gate');
    const status = await call(route, PHONE, { ...IDS, gameId: gate ? 'gtai' : 'no-such-game', room: 'x', kind: 'x', key: 'x', path: ['x'] });
    if (CLOSED_READS.includes(route.name)) expect(status).toBe(403);
    else expect([401, 403]).not.toContain(status);
  });
});

describe('the host name of a read', () => {
  const at = (host: string) => proxy(new NextRequest('http://x/api/games', { headers: { host } })).status;

  it('covers every API path', () => expect(config.matcher).toBe('/api/:path*'));

  it('passes this machine\u2019s addresses and names, and the ones the owner listed', () => {
    vi.stubEnv('POF_ALLOWED_HOSTS', 'poof.example');
    for (const host of ['localhost:3000', '127.0.0.1:3000', '192.168.1.10:3000', '[::1]:3000', `${hostname()}:3000`, 'poof.example']) expect(at(host)).toBe(200);
    vi.unstubAllEnvs();
  });

  it('refuses a name a web page could point here', () => expect(at('evil.example')).toBe(403));
});
