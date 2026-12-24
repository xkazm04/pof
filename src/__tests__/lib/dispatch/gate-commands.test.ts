/**
 * The commands a click leads to: which click, the refusal of a click that answers another list (real route handlers
 * and store), and the merge branch the Hall names (the same one the apply step merges into).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/dispatch/runner', () => ({ continueThought: () => ({ ok: true, data: { started: true } }), startThought: () => ({ ok: true }), stopThought: async () => ({ ok: true }) }));
const recipe = vi.hoisted(() => ({
  format: 'pof.recipe/1' as const, kind: 'quest' as const, title: 'A quest', room: 'story' as const,
  parts: [{ id: 'beats', title: 'Beats', gate: 'review' as const, produces: [{ id: 'outline', label: 'Outline', type: 'text' as const }] }],
  apply: { gates: ['npm run lint', 'npm test'] },
}));
vi.mock('@/lib/dispatch/recipes', () => ({ defaultRecipe: () => null, gameRecipe: () => recipe, saveGameRecipe: () => ({ ok: true }) }));

import { POST as reviewPOST } from '@/app/api/games/[gameId]/thoughts/[id]/review/route';
import { commandsMark, commandsRefusal, gateClick, mergeBranchOf, type GateSituation } from '@/lib/dispatch/gateCommands';
import { createThought, getThought, submitPart } from '@/lib/dispatch/thoughtStore';
import { thoughtPathsFor } from '@/lib/dispatch/thoughtWorktree';
import { STATUS_GATE_HEADER } from '@/lib/game-status/gate';
import { mintGateToken } from '@/lib/voice/gate';
import { GAME, makeRepos, type Repos } from './dispatchFixture';

const G = 'gtai';
const at = (state: string, partState: string, worker = 'poof', partIndex = 1): GateSituation =>
  ({ state, worker, partIndex, parts: [{ index: 0, id: 'a', state: 'approved' }, { index: 1, id: 'b', state: partState }] });

describe('which click leads to the commands', () => {
  it('approving the last part or a fitted recipe, and resuming once the last part is approved', () => {
    expect(gateClick(at('review', 'review'))).toEqual({ move: 'approve', fit: false });
    expect(gateClick({ state: 'review', worker: 'poof', partIndex: 0, parts: [{ index: 0, id: 'fit', state: 'review' }] })).toEqual({ move: 'approve', fit: true });
    expect(gateClick(at('stuck', 'approved'))).toEqual({ move: 'resume', fit: false });
    expect(gateClick(at('interrupted', 'approved'))).toEqual({ move: 'resume', fit: false });
    expect(gateClick(at('applying', 'approved', 'session'))).toEqual({ move: 'resume', fit: false });
    for (const none of [at('applying', 'approved'), at('stuck', 'stuck'), at('running', 'running'), at('review', 'review', 'poof', 0)]) expect(gateClick(none)).toBeNull();
  });

  it('a list that changed is refused, also when it is empty now; no fingerprint is refused only with commands', () => {
    const t = at('review', 'review');
    expect(commandsRefusal(t, ['a'], 'approve', commandsMark(['a']))).toBeNull();
    expect(commandsRefusal(t, ['a'], 'approve', commandsMark(['b']))).toContain('Nothing was approved');
    expect(commandsRefusal(t, [], 'approve', commandsMark(['a']))).not.toBeNull();
    expect(commandsRefusal(t, ['a'], 'approve', undefined)).not.toBeNull();
    expect(commandsRefusal(t, [], 'approve', undefined)).toBeNull();
    expect(commandsRefusal(t, ['a'], 'resume', undefined)).toBeNull();
  });
});

describe('the review route', () => {
  const prevToken = process.env.POF_OPERATOR_TOKEN;
  beforeAll(() => { delete process.env.POF_OPERATOR_TOKEN; });
  afterAll(() => { if (prevToken !== undefined) process.env.POF_OPERATOR_TOKEN = prevToken; });

  it('approves nothing until the click answers the commands there are', async () => {
    const made = createThought(G, { kind: 'quest', text: 'A heist', worker: 'poof' });
    if (!made.ok) throw new Error(made.error);
    const id = made.data.thought.id;
    expect(submitPart(G, { thoughtId: id, partIndex: 0, by: 'agent', items: [{ id: 'outline', label: 'Outline', type: 'text', text: 'x' }] }).ok).toBe(true);
    const review = async (body: object) => {
      const req = new NextRequest(`http://localhost/api/games/${G}/thoughts/${id}/review`, {
        method: 'POST', body: JSON.stringify({ action: 'approve', partIndex: 0, ...body }),
        headers: { host: 'localhost:3007', 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', [STATUS_GATE_HEADER]: mintGateToken().token },
      });
      const r = await reviewPOST(req, { params: Promise.resolve({ gameId: G, id }) } as never);
      return { status: r.status, ...(await r.json() as { error?: string }) };
    };
    for (const body of [{}, { commandsSeen: commandsMark(['npm test']) }]) {
      expect(await review(body)).toMatchObject({ status: 409, error: expect.stringContaining('Nothing was approved') });
      expect(getThought(G, id)?.state).toBe('review');
    }
    expect((await review({ commandsSeen: commandsMark(recipe.apply.gates) })).status).toBe(200);
    expect(getThought(G, id)?.state).toBe('applying');
  });
});

describe('the merge branch the Hall names', () => {
  let repos: Repos;
  beforeAll(() => { repos = makeRepos(); });

  it('is the branch the apply step merges into', async () => {
    const paths = await thoughtPathsFor(GAME, { env: { POF_GAME_ROOT_DEMO: repos.game }, repoRoot: repos.pof });
    expect(mergeBranchOf(GAME, repos.game)).toBe(paths.ok ? paths.data.mainBranch : 'no paths');
    repos.git(repos.game, 'branch', '-m', 'main', 'trunk');
    expect(mergeBranchOf(GAME, repos.game)).toBe('trunk');
    expect(mergeBranchOf(GAME, null)).toBeUndefined();
  });
});
