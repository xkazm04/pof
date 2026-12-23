/** One folder spelled two ways is one project: one paid deep evaluation, found and stopped by either spelling. */
import { describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/db', async () => {
  const { default: Database } = await import('better-sqlite3');
  const db = new Database(':memory:');
  return { getDb: () => db };
});
const startExecution = vi.fn<(...args: unknown[]) => string>(() => 'exec-1');
vi.mock('@/lib/claude-terminal/cli-service', () => ({
  startExecution: (...args: unknown[]) => startExecution(...args),
  abortExecution: () => true,
  getExecution: () => ({ status: 'running', events: [], listeners: new Set(), process: null }),
}));

import { POST, GET, DELETE } from '@/app/api/evaluator/deep-eval/route';

const BASE = 'http://localhost/api/evaluator/deep-eval';
const start = (projectPath: string) => POST(new NextRequest(BASE, { method: 'POST', body: JSON.stringify({ projectPath, ueVersion: '5.8', moduleIds: ['audio'] }) }));
const at = (project: string, method = 'GET') => new NextRequest(`${BASE}?project=${encodeURIComponent(project)}`, { method });

describe('deep evaluation of one folder under two spellings', () => {
  it('runs once, and the other spelling polls and stops it', async () => {
    expect((await start('C:/Games/Rift')).status).toBe(200);
    await Promise.resolve();
    const spawned = startExecution.mock.calls.length;
    // The agent still runs in the folder as the caller wrote it.
    expect(startExecution.mock.calls[0][0]).toBe('C:/Games/Rift');

    expect((await start('c:\\games\\rift\\')).status).toBe(409);
    expect(startExecution.mock.calls.length).toBe(spawned);
    expect((await (await GET(at('C:\\Games\\Rift'))).json()).data.job?.status).toBe('running');
    expect((await (await DELETE(at('C:/Games/Rift/', 'DELETE'))).json()).data.job?.status).toBe('cancelled');
  });
});
