/** The refine budget counts answers, not attempts: a request that failed or was cancelled gave the operator nothing. */
import { describe, it, expect, beforeEach } from 'vitest';
import { createProposalPhases, type PostJson } from '@/lib/one-shot/proposalPhases';
import { useOneShotJobStore } from '@/stores/oneShotJobStore';

const PROPOSAL = { name: 'Iron Hatchet', data: {}, rationale: 'r' };
const turns = () => useOneShotJobStore.getState().refinementTurns;

beforeEach(() => {
  const s = useOneShotJobStore.getState();
  s.reset();
  s.setPhase('proposing', { catalogId: 'items' });
  s.setDistribution({ catalogId: 'items', total: 0, byAttribute: {}, underrepresented: [], sample: [] });
  s.setProposal(PROPOSAL);
});

describe('refine turns', () => {
  it('a failed refine gives its turn back', async () => {
    const phases = createProposalPhases((async () => { throw new Error('callback timeout'); }) as PostJson);
    await expect(phases.refine('rarer')).rejects.toThrow('callback timeout');
    expect(turns()).toBe(0);
    expect(useOneShotJobStore.getState().phase).toBe('proposing');
  });

  it('a cancelled refine gives its turn back', async () => {
    const phases = createProposalPhases((() => new Promise(() => {})) as PostJson);
    void phases.refine('rarer').catch(() => {});
    expect(turns()).toBe(1);
    phases.cancel();
    expect(turns()).toBe(0);
  });

  it('an answered refine keeps its turn', async () => {
    const phases = createProposalPhases((async () => ({ ...PROPOSAL, name: 'Rare Hatchet' })) as PostJson);
    await phases.refine('rarer');
    expect(turns()).toBe(1);
  });
});
