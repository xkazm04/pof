// One vendor has one price rule. Canon `vendor-laws` sets a 30% MARGIN; the markup on cost that gives it is 43%.
import { describe, it, expect } from 'vitest';
import '@/lib/catalog/pipelines/vendors';
import { getCatalogPipeline } from '@/lib/catalog/pipeline-registry';
import type { LabEntity } from '@/components/layout-lab/useLabCatalogData';

const step = (label: string) => getCatalogPipeline('vendors')!.steps.find((s) => s.label === label)!;
const entity = { id: 'vendor-x', name: 'X', lifecycle: 'planned', data: {} } as LabEntity;
const data = (label: string) => step(label).produce(entity).data as Record<string, Record<string, unknown>>;

describe('vendor pricing', () => {
  it('states the same markup in Pricing & Restock and in Economy Sim, inside the canon margin band', () => {
    const markup = data('Pricing & Restock').pricing.markupPct as number;
    expect(markup).toBe(data('Economy Sim').economySim.markupPct);
    const margin = (100 * markup) / (100 + markup);
    expect(margin).toBeGreaterThanOrEqual(24);
    expect(margin).toBeLessThanOrEqual(36);
  });

  it('writes that markup in the brief and in the price note', () => {
    const markup = data('Economy Sim').economySim.markupPct as number;
    expect(String(data('Concept Brief').brief)).toContain(`${markup}% markup`);
    expect(String(data('Pricing & Restock').pricing.priceNote)).toContain(`itemCost × 1.${markup}`);
  });
});
