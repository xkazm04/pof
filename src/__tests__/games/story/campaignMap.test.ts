/**
 * F-11: the GTAI campaign adapter (`campaignMapOf`) over `buildCampaignGraph`. The empty ledger is the campaign
 * skeleton with "no contracts"; a package lands on the beat it realises, else in its act; the open-canon beats stay
 * locked.
 */
import { describe, expect, it } from 'vitest';
import { campaignMapOf } from '@/lib/games/story/campaignMap';
import { ACT_IDS } from '@/lib/games/gtai-quest/types';
import type { QuestDesign, QuestPackage } from '@/lib/games/gtai-quest/types';
import { CLEAN, LEDGER_QUEST } from '@/__tests__/games/gtai-quest/fixtures';

const soulJob: QuestPackage = {
  ...LEDGER_QUEST,
  ...(CLEAN as QuestDesign),
  id: 'soul-job',
  title: 'Soul Job',
  claimsBeat: 'act1.soul-1',
  story: { reads: [], writes: [{ var: 'soul_dent_unlocked', value: true }] },
} as QuestPackage;

const beat = (m: ReturnType<typeof campaignMapOf>, id: string) => m.acts.flatMap((a) => a.beats).find((b) => b.id === id);

describe('campaignMapOf', () => {
  it('the empty ledger is the campaign skeleton: every act and beat, no contracts, zero errors', () => {
    const m = campaignMapOf([]);
    expect(m.contractCount).toBe(0);
    expect(m.acts.map((a) => a.act)).toEqual([...ACT_IDS]);
    expect(m.acts.every((a) => a.quests.length === 0)).toBe(true);
    expect(beat(m, 'act1.soul-1')?.state).toBe('open');
    expect(m.findings.errors).toBe(0);
    expect(m.graph.graphId).toBe('gtai-campaign');
  });

  it('locks the protected beats (the betrayal, soul 4) with a reason', () => {
    const m = campaignMapOf([]);
    expect(m.protectedBeats.map((b) => b.id).sort()).toEqual(['act3.betrayal']);
    expect(beat(m, 'act3.betrayal')).toMatchObject({ state: 'locked' });
    expect(beat(m, 'act3.betrayal')?.lockReason).toMatch(/owner-only/);
    expect(m.protectedVars.sort()).toEqual(['act_antagonist_order', 'betrayer']);
  });

  it('places a quest that realises no beat in its act', () => {
    const m = campaignMapOf([LEDGER_QUEST]);
    const act1 = m.acts.find((a) => a.act === 'act1');
    expect(m.contractCount).toBe(1);
    expect(act1?.quests).toEqual([expect.objectContaining({ id: 'witnesses-are-crumbs', placedOn: null, status: 'built' })]);
    expect(m.graph.nodes.some((n) => n.id === 'quest.witnesses-are-crumbs')).toBe(true);
  });

  it('places a claiming quest on its beat and marks the beat realised, read back from the graph', () => {
    const m = campaignMapOf([soulJob]);
    expect(beat(m, 'act1.soul-1')).toMatchObject({ state: 'claimed', claimedBy: 'soul-job' });
    expect(m.acts.find((a) => a.act === 'act1')?.quests[0]).toMatchObject({ id: 'soul-job', placedOn: 'act1.soul-1' });
  });

  it('a claim on a locked beat is not placed and the beat stays locked', () => {
    const rogue = { ...soulJob, id: 'rogue', act: 'act3', claimsBeat: 'act3.betrayal', story: { reads: [], writes: [{ var: 'q_rogue', value: true }] } } as QuestPackage;
    const m = campaignMapOf([rogue]);
    expect(beat(m, 'act3.betrayal')?.state).toBe('locked');
    expect(m.acts.find((a) => a.act === 'act3')?.quests[0]).toMatchObject({ claimsBeat: 'act3.betrayal', placedOn: null });
  });
});
