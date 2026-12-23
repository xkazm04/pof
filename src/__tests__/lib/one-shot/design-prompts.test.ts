import { describe, it, expect } from 'vitest';
import { buildProposalPrompt, buildRefinePrompt } from '@/lib/one-shot/design-prompts';
import type { CatalogDistribution } from '@/lib/catalog/gap-analysis';
import { CANON_SEED } from '@/lib/catalog/canon/canon-seed';

const rules = CANON_SEED;

const dist: CatalogDistribution = {
  catalogId: 'items',
  total: 7,
  byAttribute: { rarity: { Common: 5, Rare: 2 }, type: { Weapon: 4, Armor: 3 } },
  underrepresented: [{ attribute: 'type', value: 'Accessory', count: 0, expected: 2 }],
  sample: [
    { id: 'item-1', catalogId: 'items', name: 'Iron Longsword', categoryPath: [], tags: [], lifecycle: 'planned', data: { type: 'Weapon', subtype: 'Sword', rarity: 'Common', level: 1 } } as any,
  ],
};

describe('buildProposalPrompt', () => {
  it('contains the catalog id + total + a histogram', () => {
    const p = buildProposalPrompt('items', dist, rules);
    expect(p).toMatch(/items/i);
    expect(p).toMatch(/Total entities: 7/);
    expect(p).toMatch(/rarity/);
    expect(p).toMatch(/Common: 5/);
  });

  it('cites the under-represented niches', () => {
    const p = buildProposalPrompt('items', dist, rules);
    expect(p).toMatch(/Accessory/);
  });

  it('includes the per-catalog data schema clause', () => {
    const p = buildProposalPrompt('items', dist, rules);
    expect(p).toMatch(/schema/i);
    expect(p).toMatch(/rarity/);
  });

  it('embeds the @@CALLBACK marker', () => {
    const p = buildProposalPrompt('items', dist, rules);
    expect(p).toMatch(/@@CALLBACK:[^\s]+/);
    expect(p).toMatch(/@@END_CALLBACK/);
  });

  it('respects the userHint', () => {
    const p = buildProposalPrompt('items', dist, rules, 'a melee weapon at tier 4');
    expect(p).toMatch(/melee weapon at tier 4/);
  });
});

/** The JSON template inside the prompt's callback block: only its fields come back to the app. */
const callbackTemplate = (p: string) => p.slice(p.indexOf('@@CALLBACK:'), p.indexOf('@@END_CALLBACK'));

describe('what the callback carries', () => {
  it('asks for the rationale inside the block, the only part that is read', () => {
    expect(callbackTemplate(buildProposalPrompt('items', dist, rules))).toMatch(/"rationale":/);
    const prior = { name: 'Iron Axe', data: {}, rationale: 'fills the gap' };
    expect(callbackTemplate(buildRefinePrompt('items', dist, rules, prior, 'heavier'))).toMatch(/"rationale":/);
  });
});

describe('buildRefinePrompt keeps what the operator chose', () => {
  const prior = { name: 'Iron Axe', data: {}, rationale: 'fills the gap' };
  const target = { attribute: 'type', value: 'Accessory', count: 0, expected: 2 };

  it('stays on the picked gap', () => {
    const p = buildRefinePrompt('items', dist, rules, prior, 'heavier', { target });
    expect(p).toMatch(/## Target gap/);
    expect(p).toMatch(/fills the Target gap/);
    expect(p).not.toMatch(/Identify the most valuable gap/);
  });

  it('keeps the first direction beside the adjustment', () => {
    expect(buildRefinePrompt('items', dist, rules, prior, 'heavier', { userHint: 'for the swamp zone' })).toMatch(/for the swamp zone/);
  });
});

describe('buildRefinePrompt', () => {
  it('embeds the prior proposal + user input', () => {
    const proposal = { name: 'Iron Axe', data: { type: 'Weapon', subtype: 'Axe' }, rationale: 'fills the gap' };
    const p = buildRefinePrompt('items', dist, rules, proposal, 'make it heavier');
    expect(p).toMatch(/Iron Axe/);
    expect(p).toMatch(/make it heavier/);
  });
});

// ── catalog-gap-analysis/A: absence is never rendered as balance ──────────────────────────
describe('buildProposalPrompt — coverage honesty', () => {
  it('a catalog with no gap basis renders "not measured", never "balanced"', () => {
    const quests: CatalogDistribution = {
      catalogId: 'quests', total: 3, byAttribute: {}, underrepresented: [], sample: [],
      gapBasis: 'none', unmeasured: ['status', 'area'],
      coverage: { status: { covered: 0, of: 3 }, area: { covered: 0, of: 3 } },
    };
    const p = buildProposalPrompt('quests', quests, rules);
    expect(p).toContain('not measured');
    expect(p).not.toContain('distribution looks balanced');
  });

  it('[guard] an expected-share gap row still renders verbatim', () => {
    const items: CatalogDistribution = {
      ...dist,
      underrepresented: [{ attribute: 'rarity', value: 'Common', count: 34, expected: 57 }],
      gapBasis: 'expected-share',
    };
    expect(buildProposalPrompt('items', items, rules)).toContain('rarity=Common: expected ~57, have 34');
  });

  it('an old persisted distribution (no gapBasis) with no rows is not called balanced', () => {
    const old: CatalogDistribution = { ...dist, underrepresented: [] };
    expect(buildProposalPrompt('items', old, rules)).not.toContain('distribution looks balanced');
  });
});

// ── catalog-gap-analysis/B: the operator's picked gap is the proposal's target ────────────
describe('buildProposalPrompt — target gap', () => {
  const target = { attribute: 'rarity', value: 'Common', count: 34, expected: 57 };

  it('renders the picked gap as a Target gap section and stops delegating the pick', () => {
    const p = buildProposalPrompt('items', dist, rules, undefined, target);
    expect(p).toContain('## Target gap');
    expect(p).toContain('rarity=Common: expected ~57, have 34');
    expect(p).not.toContain("designer's call");
  });

  it('[guard] without a target the prompt is unchanged: no Target gap section', () => {
    expect(buildProposalPrompt('items', dist, rules)).not.toContain('## Target gap');
  });
});
