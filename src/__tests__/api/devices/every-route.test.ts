// @vitest-environment node
/**
 * Every route of `src/app/api` and every page, by what another machine that was not let in may do with it: ask to be let
 * in, and nothing else. The door (`src/proxy.ts`) refuses the rest, reads included; behind it a writing route refuses by
 * itself too. A new writing route has no row here and fails.
 */
import { describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { join, relative } from 'node:path';
import { NextRequest } from 'next/server';
import { config, proxy } from '@/proxy';
import { AT, DESK, PHONE, desk, params } from './fixtures';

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
  'POST games/[gameId]/files/stamps': 'question',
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
  'POST series/[id]/write': 'operator',
  'DELETE story/graphs/[graphId]': 'operator',
  'POST story/graphs': 'operator',
  'DELETE story/walk/[jobId]': 'operator',
  'POST story/walk': 'operator',
};

/** Reads that refuse by themselves as well: page tokens, what only an agent or the owner at the desk reads. */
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

  it.each(each(false).filter((r) => CLOSED_READS.includes(r.name)))('$key refuses by itself', async (route) => {
    expect(await call(route, PHONE, IDS)).toBe(403);
  });
});

describe('the door', () => {
  /** The path of a route or page as an address, every `[id]` filled. */
  const path = (name: string) => `/${name}`.replace(/\[(?:\.\.\.)?\w+\]/g, 'x');
  const through = (to: string, headers: Record<string, string>, method = 'GET') => proxy(new NextRequest(`${AT}${to}`, { method, headers }));
  const passed = (r: Response) => r.headers.get('x-middleware-next') === '1';
  /** What a device needs to ask, and all it gets. */
  const ASKING = ['GET devices/me', 'POST devices/request', 'POST devices/claim'];
  const ALL = [...each(true), ...each(false)];

  it('knows all the routes', () => {
    expect(ALL.length).toBeGreaterThan(80);
    expect(ASKING.filter((k) => !ALL.some((r) => r.key === k))).toEqual([]);
  });

  it.each(ALL)('$key: closed to a device that was not let in, open to this computer', async (route) => {
    const to = path(`api/${route.name}`), refused = through(to, forged(), route.verb);
    expect(passed(through(to, DESK, route.verb))).toBe(true);
    if (ASKING.includes(route.key)) { expect(passed(refused)).toBe(true); return; }
    expect(refused.status).toBe(403);
    expect(((await refused.json()) as { error: string }).error).toContain('Ask to use this device');
  });

  it('is not walked around by another spelling of an address', () => {
    for (const to of ['/api/games/', '/api/devices/me/../../games', '/%61pi/games', '/api/devices/me/x']) expect(passed(through(to, PHONE)), to).toBe(false);
  });

  it('lets a tool on another machine in with the operator token only', () => {
    vi.stubEnv('POF_OPERATOR_TOKEN', 's3cret');
    expect(passed(through('/api/games', { ...PHONE, 'x-operator-token': 's3cret' }))).toBe(true);
    expect(passed(through('/api/games', { ...PHONE, authorization: 'Bearer s3cret' }))).toBe(true);
    expect(through('/api/games', { ...PHONE, 'x-operator-token': 'wrong' }).status).toBe(403);
    // At this computer a read needs none.
    expect(passed(through('/api/games', DESK))).toBe(true);
    vi.unstubAllEnvs();
  });

  /** `/` reads the game in the browser. A page that is only an old address sends to it. Any other may hold a game's words. */
  it('stands before every page the server may fill', () => {
    const APP = join(process.cwd(), 'src', 'app');
    const pages = readdirSync(APP, { recursive: true, encoding: 'utf8' }).map((f) => f.replace(/\\/g, '/')).filter((f) => /(^|\/)page\.tsx$/.test(f));
    const filled = pages.filter((f) => f !== 'page.tsx' && !/\bredirect\(/.test(readFileSync(join(APP, f), 'utf8'))).map((f) => `/${f.replace(/\/page\.tsx$/, '')}`);
    expect(filled.length).toBeGreaterThan(1);
    expect(config.matcher).toEqual(['/api/:path*', ...filled.sort().reverse()]);
    for (const page of filled) {
      const r = through(`${page}?g=my-game&from=x`, PHONE);
      expect([r.status, r.headers.get('location')]).toEqual([307, `${AT}/?g=my-game`]);
      expect(passed(through(page, DESK))).toBe(true);
    }
  });
});

describe('the host name of a read', () => {
  const at = (host: string) => proxy(new NextRequest('http://x/api/games', { headers: { ...DESK, host } })).status;

  it('passes this machine\u2019s addresses and names, and the ones the owner listed', () => {
    vi.stubEnv('POF_ALLOWED_HOSTS', 'poof.example');
    for (const host of ['localhost:3000', '127.0.0.1:3000', '192.168.1.10:3000', '[::1]:3000', `${hostname()}:3000`, 'poof.example']) expect(at(host)).toBe(200);
    vi.unstubAllEnvs();
  });

  it('refuses a name a web page could point here', () => expect(at('evil.example')).toBe(403));
});
