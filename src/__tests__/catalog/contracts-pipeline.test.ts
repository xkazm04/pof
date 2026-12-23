/**
 * The `contracts` row (spark gta-quest-loop, WP2): registration, the four-state gradability and the stub produce.
 * What each step derives from a quest folder is `src/__tests__/lib/games/quests/questRead.test.ts`'s.
 */
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { QuestVerdict } from '@/lib/games/gtai-quest/types';

const inject = vi.hoisted(() => ({ verdict: null as QuestVerdict | null, proposals: [] as { pathId: string; title: string }[] }));
vi.mock('@/lib/games/gtai-quest/assess', () => ({
  assessQuest: (subject: string) => inject.verdict ?? { subject, guards: [], blockedBy: [], blocked: false },
}));
vi.mock('@/lib/games/gtai-quest/loadContext', () => ({
  loadQuestContext: () => ({ economy: null, voiceBibles: new Set(), cast: new Set(), ledger: [], judge: null }),
  loadProposals: () => inject.proposals,
  loadLedger: () => [],
}));

import '@/lib/catalog/pipelines/registry.generated';
import { getCatalogPipeline } from '@/lib/catalog/pipeline-registry';
import { stepGradability } from '@/lib/catalog/acceptance/stepGradability';
import { hasRegisteredChecker } from '@/lib/catalog/headless';
import { CONTRACT_STEPS, contractEntityId } from '@/lib/games/quests/questSnapshot';
import { readQuestSnapshot } from '@/lib/games/quests/questRead';
import { contractEntity } from '@/lib/games/quests/questMirror';
import { verdict, writeQuest } from '@/__tests__/lib/games/quests/questFixture';

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'pof-contracts-'));
afterAll(() => fs.rmSync(ROOT, { recursive: true, force: true }));
beforeEach(() => {
  fs.rmSync(path.join(ROOT, 'games'), { recursive: true, force: true });
  inject.verdict = null;
  inject.proposals = [];
});

describe('contracts pipeline — registration', () => {
  const pipeline = getCatalogPipeline('contracts')!;

  it('registers exactly the five steps, in order, and declares its packaging exemption', () => {
    expect(pipeline.steps.map((s) => s.label)).toEqual(['Council', 'Plan', 'Guards', 'Package', 'In-game']);
    expect(CONTRACT_STEPS.map((s) => s.label)).toEqual(pipeline.steps.map((s) => s.label));
    expect(pipeline.packagingExempt).toMatch(/Godot/);
  });

  it('every step is server-gradable as `registered` — never `unknown`', () => {
    for (const s of pipeline.steps) expect(stepGradability('contracts', s.label, hasRegisteredChecker)).toEqual({ kind: 'registered' });
  });

  it('stub produce on an unsynced entity writes the awaiting-sync marker and defers at L3 with the reason', () => {
    for (const s of pipeline.steps) {
      const out = s.produce({ id: 'contract-awaiting-sync', name: 'Starter', lifecycle: 'planned', data: {} }, 'push it');
      const r = s.accept(out.data!);
      expect(r.status, s.label).toBe('deferred');
      expect(r.tier, s.label).toBe('L3');
      expect(r.reason, s.label).toMatch(/awaiting quest sync/);
    }
  });

  it('stub produce on a synced entity re-projects the mirrored folder read (never invents)', () => {
    writeQuest(ROOT, 'fax-jam', { selftest: 'succeeded', frame: true });
    inject.verdict = verdict('fax-jam');
    const entity = contractEntity(readQuestSnapshot(ROOT, 'fax-jam'));
    expect(entity.id).toBe(contractEntityId('fax-jam'));
    expect(entity.provenance).toMatchObject({ kind: 'authored', canonProfile: 'gtai' });
    const lab = { id: entity.id, name: entity.name, lifecycle: 'planned' as const, data: entity.data };
    const statuses = pipeline.steps.map((s) => s.accept(s.produce(lab).data!).status);
    expect(statuses).toEqual(['pass', 'pass', 'pass', 'pass', 'pass']);
  });
});
