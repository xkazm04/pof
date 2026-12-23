/** The spend ledger, the task registry and the prompt experiments are the app's own records: a page on another
 *  website must not lift the budget, end a task or make its own prompt the one every run gets. */
import { describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';

const db = vi.hoisted(() => ({ setBudgetConfig: vi.fn((c: unknown) => c), recordSpend: vi.fn((r: unknown) => r) }));
vi.mock('@/lib/cli-spend-db', () => ({
  ...db, getSpendDashboard: vi.fn(), getBudgetStatus: vi.fn(), getTaskTypeEstimate: vi.fn(),
}));
const engine = vi.hoisted(() => ({ restoreVariant: vi.fn(() => ({ id: 'v1' })) }));
vi.mock('@/lib/prompt-evolution/engine', () => engine);
vi.mock('@/lib/prompt-evolution/judge-fitness', () => ({}));
vi.mock('@/lib/session-analytics-db', () => ({}));

import { POST as SPEND } from '@/app/api/cli-spend/route';
import { POST as TASK, DELETE as TASK_DELETE } from '@/app/api/cli-task-registry/route';
import { POST as PROMPTS } from '@/app/api/prompt-evolution/route';

const CALLS: Record<string, { run: (r: NextRequest) => Promise<Response>; method: string; body?: unknown }> = {
  'cli-spend': { run: SPEND, method: 'POST', body: { action: 'set-budget', dailyLimitUsd: 9999 } },
  'cli-task-registry': { run: TASK, method: 'POST', body: { action: 'complete', taskId: 't1' } },
  'cli-task-registry (delete)': { run: TASK_DELETE, method: 'DELETE' },
  'prompt-evolution': { run: PROMPTS, method: 'POST', body: { action: 'restore-variant', variantId: 'v1' } },
};
const send = (name: string, origin?: string) => {
  const { run, method, body } = CALLS[name];
  return run(new NextRequest('http://localhost:3001/api/x?taskId=t1', {
    method,
    headers: { host: 'localhost:3001', 'content-type': 'text/plain', ...(origin ? { origin } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }));
};

describe.each(Object.keys(CALLS))('%s', (name) => {
  it('refuses another website and writes nothing', async () => {
    expect((await send(name, 'https://evil.example')).status).toBe(403);
    expect((await send(name, 'null')).status).toBe(403);
    expect(db.setBudgetConfig).not.toHaveBeenCalled();
    expect(engine.restoreVariant).not.toHaveBeenCalled();
  });

  it('serves this app and a caller that is no page', async () => {
    expect((await send(name, 'http://localhost:3001')).status).toBe(200);
    expect((await send(name)).status).toBe(200);
    vi.clearAllMocks();
  });
});
