/** A proposal is designed under the rules the operator keeps, as stored, not the ones the app shipped with. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const cli = vi.hoisted(() => ({
  startExecution: vi.fn((_cwd: string, _prompt: string) => 'exec-1'),
  awaitCallback: vi.fn(async () => ({ name: 'X', data: {} })),
}));
vi.mock('@/lib/claude-terminal/cli-service', () => cli);
vi.mock('@/lib/one-shot/proposal-link-context', () => ({ seededLinkContext: () => ({}) }));
vi.mock('@/lib/project-rules-db', () => ({
  listRules: () => [
    { id: 'game-mine', category: 'game', scope: 'global', title: 'No fire magic', body: 'Fire never appears in this world.', profile: 'pof' },
    { id: 'game-other', category: 'game', scope: 'global', title: 'Other world', body: 'Belongs to another game.', profile: 'some-other-game' },
  ],
}));

import { POST as PROPOSE } from '@/app/api/one-shot/propose/route';
import { POST as REFINE } from '@/app/api/one-shot/refine/route';

const distribution = { catalogId: 'items', total: 0, byAttribute: {}, underrepresented: [], sample: [] };
const ROUTES = {
  propose: { run: PROPOSE, body: { catalogId: 'items', distribution } },
  refine: { run: REFINE, body: { catalogId: 'items', distribution, prior: { name: 'A', data: {}, rationale: '' }, userInput: 'rarer' } },
};

beforeEach(() => { vi.clearAllMocks(); });

describe.each(Object.keys(ROUTES) as (keyof typeof ROUTES)[])('POST /api/one-shot/%s', (name) => {
  it('puts the stored rules of this profile in the prompt', async () => {
    await ROUTES[name].run(new NextRequest(`http://localhost/api/one-shot/${name}`, { method: 'POST', body: JSON.stringify(ROUTES[name].body) }));
    const prompt = cli.startExecution.mock.calls[0][1];
    expect(prompt).toContain('Fire never appears in this world.');
    expect(prompt).not.toContain('Belongs to another game.');
  });
});
