/**
 * The combat map states the enemies' life twice: in words on Waves & Spawns, and behind the threat
 * score on Balance. Both must be the one the area level gives (ARPG-LAWS 6c).
 */
import { describe, expect, it } from 'vitest';
import '@/lib/catalog/pipelines/combat-map';
import { getCatalogPipeline } from '@/lib/catalog/pipeline-registry';
import type { LabEntity } from '@/components/layout-lab/useLabCatalogData';

const arena = { id: 'arena-ravaged-courtyard', name: 'Ravaged Courtyard' } as LabEntity;
const data = (label: string) =>
  getCatalogPipeline('combat-map')!.steps.find((s) => s.label === label)!.produce(arena).data as Record<string, never>;

const NORM_HP = 60;

describe('combat map: one life total per enemy', () => {
  const [hounds, warriors] = (data('Waves & Spawns').waves as { waveDetails: { count: number; rarityComposition: { Normal: number; Magic: number; note: string } }[] }).waveDetails;
  const balance = data('Balance').balance as { wave1Threat: number; wave2Threat: number; derivedThreatScore: number };
  const stated = (note: string) => [...note.matchAll(/\u2248 (\d+) HP/g)].map((m) => Number(m[1]));

  it('the words give the life the area level gives', () => {
    expect(stated(hounds.rarityComposition.note)).toEqual([Math.round(15 * 1.06 ** 19)]);
    expect(stated(warriors.rarityComposition.note)).toEqual([121, 212]);
  });

  it('the threat score comes from the same life', () => {
    const [hound] = stated(hounds.rarityComposition.note);
    const [normal, magic] = stated(warriors.rarityComposition.note);
    expect(balance.wave1Threat).toBeCloseTo((hounds.rarityComposition.Normal * hound / NORM_HP) * 2, 2);
    const r = warriors.rarityComposition;
    expect(balance.wave2Threat).toBeCloseTo(((r.Normal * normal + r.Magic * magic) / NORM_HP) * 4, 2);
    expect(balance.derivedThreatScore).toBe(102.1);
  });
});
