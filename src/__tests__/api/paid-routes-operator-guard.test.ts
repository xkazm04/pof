/**
 * Five routes start a paid model call or a Claude CLI run: deep-eval, the two verify routes,
 * scenario and audio-gen. A cross-site page can POST a text/plain body with no CORS preflight,
 * so each must refuse a foreign Origin (403) and, when POF_OPERATOR_TOKEN is set, a caller
 * without the token (401) before anything is read, spawned or billed.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-vitest/paid-guard-${process.pid}/pof.db`;
});

const startExecution = vi.fn<(...a: unknown[]) => string>(() => 'exec-1');
vi.mock('@/lib/claude-terminal/cli-service', () => ({
  startExecution: (...a: unknown[]) => startExecution(...a),
  abortExecution: () => true,
  getExecution: () => ({ status: 'running', events: [], listeners: new Set(), process: null }),
}));
const recognize = vi.fn();
vi.mock('@/lib/vision/router', () => ({ recognize: (...a: unknown[]) => recognize(...a) }));

import * as deepEval from '@/app/api/evaluator/deep-eval/route';
import * as visual from '@/app/api/verify/visual/route';
import * as animation from '@/app/api/verify/animation/route';
import * as scenario from '@/app/api/scenario/route';
import * as audioGen from '@/app/api/audio-gen/route';

type Handler = (req: NextRequest) => Promise<Response>;
const DOORS: [string, string, Handler][] = [
  ['POST evaluator/deep-eval', 'POST', deepEval.POST],
  ['DELETE evaluator/deep-eval', 'DELETE', deepEval.DELETE],
  ['POST verify/visual', 'POST', visual.POST],
  ['POST verify/animation', 'POST', animation.POST],
  ['POST scenario', 'POST', scenario.POST as Handler],
  ['POST audio-gen', 'POST', audioGen.POST],
  ['PATCH audio-gen', 'PATCH', audioGen.PATCH],
  ['DELETE audio-gen', 'DELETE', audioGen.DELETE],
];

const BODY = JSON.stringify({
  projectPath: 'C:/p', ueVersion: '5.8', moduleIds: ['audio'],
  moduleId: 'm', itemId: 'i', screenshotPath: 'C:/none.png',
  name: 'n', intent: 'walk', frameDir: 'C:/none',
  provider: 'elevenlabs', kind: 'sfx', prompt: 'a door', setName: 's',
});

function call(method: string, headers: Record<string, string>): NextRequest {
  return new NextRequest('http://localhost:3001/api/x?project=C:/p&assetId=nope', {
    method,
    headers: { 'Content-Type': 'text/plain', host: 'localhost:3001', ...headers },
    ...(method === 'DELETE' ? {} : { body: BODY }),
  });
}

const saved = process.env.POF_OPERATOR_TOKEN;
const fetchSpy = vi.fn(() => Promise.reject(new Error('no network in tests')));

beforeEach(() => {
  delete process.env.POF_OPERATOR_TOKEN;
  delete process.env.SCENARIO_API_KEY;
  delete process.env.ELEVENLABS_API_KEY;
  startExecution.mockClear();
  recognize.mockClear();
  fetchSpy.mockClear();
  vi.stubGlobal('fetch', fetchSpy);
});
afterEach(() => {
  vi.unstubAllGlobals();
  if (saved === undefined) delete process.env.POF_OPERATOR_TOKEN;
  else process.env.POF_OPERATOR_TOKEN = saved;
});

describe('routes that spend or spawn', () => {
  it.each(DOORS)('%s refuses another website with 403 and starts nothing', async (_name, method, handler) => {
    const res = await handler(call(method, { origin: 'https://evil.example' }));
    expect(res.status).toBe(403);
    expect(startExecution).not.toHaveBeenCalled();
    expect(recognize).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each(DOORS)('%s refuses a caller without the token when one is set', async (_name, method, handler) => {
    process.env.POF_OPERATOR_TOKEN = 'secret';
    expect((await handler(call(method, {}))).status).toBe(401);
  });

  it.each(DOORS.filter(([name]) => !name.includes('deep-eval')))('%s still answers its own page and a caller that is no page', async (_name, method, handler) => {
    for (const headers of [{ origin: 'http://localhost:3001' }, {}] as Record<string, string>[]) {
      expect([401, 403]).not.toContain((await handler(call(method, headers))).status);
    }
  });
});
