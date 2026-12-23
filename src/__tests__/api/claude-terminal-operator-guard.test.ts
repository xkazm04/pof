/**
 * Starting or stopping a Claude session (permissions skipped) must not be reachable from another web page:
 * a link or an image can only issue a GET, and a cross-site form can POST.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

const cli = vi.hoisted(() => ({
  startExecution: vi.fn(() => 'exec-1'),
  abortExecution: vi.fn(() => true),
  getExecution: vi.fn(() => ({ id: 'exec-1', events: [], status: 'running', logFilePath: null, listeners: new Set() })),
  subscribeToExecution: vi.fn(() => () => {}),
}));
vi.mock('@/lib/claude-terminal/cli-service', () => cli);

import { POST, DELETE } from '@/app/api/claude-terminal/query/route';
import { GET as STREAM } from '@/app/api/claude-terminal/stream/route';

const ORIGIN = 'http://localhost:3000';
const post = (headers: Record<string, string>) => POST(new NextRequest(`${ORIGIN}/api/claude-terminal/query`, {
  method: 'POST', headers: { host: 'localhost:3000', ...headers }, body: JSON.stringify({ projectPath: 'C:/p', prompt: 'do it' }),
}));
const del = (headers: Record<string, string>) => DELETE(new NextRequest(`${ORIGIN}/api/claude-terminal/query?executionId=exec-1`, {
  method: 'DELETE', headers: { host: 'localhost:3000', ...headers },
}));

beforeEach(() => { vi.clearAllMocks(); });
afterEach(() => { vi.unstubAllEnvs(); });

describe('claude-terminal: only this app may start or stop a session', () => {
  it('a GET of the stream route never starts a session', async () => {
    const res = await STREAM(new NextRequest(`${ORIGIN}/api/claude-terminal/stream?projectPath=C%3A%2Fp&prompt=do%20it`));
    expect(cli.startExecution).not.toHaveBeenCalled();
    expect(res.status).toBe(400);
  });

  it('a cross-site POST or DELETE is refused before anything starts or stops', async () => {
    const evil = { origin: 'https://evil.example', 'content-type': 'text/plain' };
    expect((await post(evil)).status).toBe(403);
    expect((await del(evil)).status).toBe(403);
    expect(cli.startExecution).not.toHaveBeenCalled();
    expect(cli.abortExecution).not.toHaveBeenCalled();
  });

  it('with an operator token configured, a call without it is refused', async () => {
    vi.stubEnv('POF_OPERATOR_TOKEN', 'secret');
    expect((await post({})).status).toBe(401);
    expect((await post({ authorization: 'Bearer secret' })).status).toBe(200);
  });

  it('this app\'s own page keeps working', async () => {
    expect((await post({ origin: ORIGIN })).status).toBe(200);
    expect((await del({ origin: ORIGIN })).status).toBe(200);
  });
});
