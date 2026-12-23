/**
 * A one-shot route owns the session it starts: it runs in the UE project FOLDER, and it ends when the
 * operator cancels (the panel aborts its request) instead of running on, editing and billing.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import path from 'node:path';

const cli = vi.hoisted(() => ({
  startExecution: vi.fn((_cwd: string) => 'exec-1'),
  awaitCallback: vi.fn(async (_id: string, _opts: { signal?: AbortSignal }) => ({ name: 'X', data: {} })),
}));
vi.mock('@/lib/claude-terminal/cli-service', () => cli);
vi.mock('@/lib/pipeline-artifacts-db', () => ({ listArtifacts: () => [], upsertArtifact: vi.fn() }));
vi.mock('@/lib/project-rules-db', () => ({ listRules: () => [] }));
vi.mock('@/lib/one-shot/proposal-link-context', () => ({ seededLinkContext: () => ({}) }));

import { POST as PROPOSE } from '@/app/api/one-shot/propose/route';
import { POST as REFINE } from '@/app/api/one-shot/refine/route';
import { POST as STEP } from '@/app/api/one-shot/step/route';
import { getCatalogPipeline } from '@/lib/catalog/pipeline-registry';

const distribution = { catalogId: 'spellbook', total: 0, byAttribute: {}, underrepresented: [], sample: [] };
const stepLabel = () => getCatalogPipeline('spellbook')!.steps[0].label;
const ROUTES = {
  propose: { run: PROPOSE, body: () => ({ catalogId: 'spellbook', distribution }) },
  refine: { run: REFINE, body: () => ({ catalogId: 'spellbook', distribution, prior: { name: 'A', data: {}, rationale: '' }, userInput: 'rarer' }) },
  step: { run: STEP, body: () => ({ catalogId: 'spellbook', entityId: 'draft-1', stepLabel: stepLabel(), mode: 'cli', proposal: { name: 'A', data: {} } }) },
};

function request(body: unknown, signal: AbortSignal): NextRequest {
  return new NextRequest('http://localhost/api/one-shot/x', { method: 'POST', body: JSON.stringify(body), signal });
}

beforeEach(() => { vi.clearAllMocks(); });
afterEach(() => { vi.unstubAllEnvs(); });

describe.each(Object.keys(ROUTES) as (keyof typeof ROUTES)[])('POST /api/one-shot/%s', (name) => {
  it('hands its request signal to the wait, so a cancelled request stops the session', async () => {
    const ctl = new AbortController();
    const { run, body } = ROUTES[name];
    await run(request(body(), ctl.signal));
    const signal = cli.awaitCallback.mock.calls[0]?.[1]?.signal;
    expect(signal).toBeInstanceOf(AbortSignal);
    ctl.abort();
    expect(signal!.aborted).toBe(true);
  });

  it('starts the session in the project folder, not at the .uproject file', async () => {
    const root = path.join('C:', 'Games', 'My Game');
    vi.stubEnv('POF_UE_UPROJECT', path.join(root, 'MyGame.uproject'));
    const { run, body } = ROUTES[name];
    await run(request(body(), new AbortController().signal));
    expect(cli.startExecution.mock.calls[0][0]).toBe(root);
  });
});
