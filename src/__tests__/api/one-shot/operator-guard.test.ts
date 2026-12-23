/** The one-shot routes start a Claude session with permissions skipped, so another web page must not reach them. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const cli = vi.hoisted(() => ({ startExecution: vi.fn(() => 'exec-1'), awaitCallback: vi.fn(async () => ({ name: 'X', data: {} })) }));
vi.mock('@/lib/claude-terminal/cli-service', () => cli);
vi.mock('@/lib/pipeline-artifacts-db', () => ({ listArtifacts: () => [], upsertArtifact: vi.fn() }));
vi.mock('@/lib/project-rules-db', () => ({ listRules: () => [] }));
vi.mock('@/lib/one-shot/proposal-link-context', () => ({ seededLinkContext: () => ({}) }));

import { POST as PROPOSE } from '@/app/api/one-shot/propose/route';
import { POST as REFINE } from '@/app/api/one-shot/refine/route';
import { POST as STEP } from '@/app/api/one-shot/step/route';
import { getCatalogPipeline } from '@/lib/catalog/pipeline-registry';

const distribution = { catalogId: 'spellbook', total: 0, byAttribute: {}, underrepresented: [], sample: [] };
const ROUTES = {
  propose: { run: PROPOSE, body: () => ({ catalogId: 'spellbook', distribution }) },
  refine: { run: REFINE, body: () => ({ catalogId: 'spellbook', distribution, prior: { name: 'A', data: {}, rationale: '' }, userInput: 'rarer' }) },
  step: { run: STEP, body: () => ({ catalogId: 'spellbook', entityId: 'draft-1', stepLabel: getCatalogPipeline('spellbook')!.steps[0].label, mode: 'cli', proposal: { name: 'A', data: {} } }) },
};
const call = (name: keyof typeof ROUTES, origin: string) => ROUTES[name].run(new NextRequest(`http://localhost:3000/api/one-shot/${name}`, {
  method: 'POST', headers: { host: 'localhost:3000', origin, 'content-type': 'text/plain' }, body: JSON.stringify(ROUTES[name].body()),
}));

beforeEach(() => { vi.clearAllMocks(); });

describe.each(Object.keys(ROUTES) as (keyof typeof ROUTES)[])('POST /api/one-shot/%s', (name) => {
  it('refuses another site before a session starts, and serves this app', async () => {
    expect((await call(name, 'https://evil.example')).status).toBe(403);
    expect(cli.startExecution).not.toHaveBeenCalled();
    await call(name, 'http://localhost:3000');
    expect(cli.startExecution).toHaveBeenCalledTimes(1);
  });
});
