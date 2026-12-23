/**
 * The Items reference walk (`e2e/catalog-items-reference.spec.ts`) runs in a browser, outside `validate`. This file holds
 * what can be held without one: the walk finds a step by its label, asks the server what it stored for every step, and the
 * two questions it asks can be answered with yes for all 18 steps.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import '@/lib/catalog/pipelines/registry.generated';
import { catalogManifest } from '@/components/layout-lab/catalogManifest';
import { produceItemStep } from '@/components/layout-lab/itemsLabelOwner';
import { serverCheckerFor } from '@/lib/catalog/headless';
import { withProduceDirection, readProduceDirection } from '@/lib/catalog/produceDirection';
import { CATALOG_SECTIONS } from '@/lib/catalog/sections';

const SPEC = readFileSync(resolve(process.cwd(), 'e2e', 'catalog-items-reference.spec.ts'), 'utf8');
const STEPS = catalogManifest('items').steps;

describe('Items reference walk', () => {
  it('opens a step by its label, never by a typed number', () => {
    expect(SPEC.match(/selectStep\(page, \d+\)/g)).toBeNull();
    expect(STEPS.filter((s) => s === 'Test Gate')).toHaveLength(1);
  });

  it('asks the server for the stored verdict and the stored direction, as the general walk does', () => {
    const general = readFileSync(resolve(process.cwd(), 'e2e', 'catalog-pipeline-walker.spec.ts'), 'utf8');
    for (const ask of ['await expectPersistedConfigComplete(', 'await expectPersistedDirection(']) {
      expect(general, `general walk: ${ask}`).toContain(ask);
      expect(SPEC, `Items walk: ${ask}`).toContain(ask);
    }
  });

  it('records its result where the validate guard reads it', () => {
    expect(SPEC).toMatch(/writeReferenceWalk\('items', ITEMS_STEPS, true\)/);
    expect(SPEC).toMatch(/writeReferenceWalk\('items', ITEMS_STEPS, false\)/);
  });

  it.each(STEPS)('%s: the server grades what a produce stores as pass or deferred, and the direction stays on it', (label) => {
    // The walk opens the first seeded item.
    const first = CATALOG_SECTIONS.find((s) => s.catalogId === 'items')!.seed()[0];
    const entity = { id: first.id, name: first.name, lifecycle: 'planned' as const, data: (first as { data?: unknown }).data };
    const out = withProduceDirection(produceItemStep(entity, label)!, { direction: `reference ${label}`, prompt: 'p' });
    expect(['pass', 'deferred']).toContain(serverCheckerFor('items', label)!(out.data ?? {}).status);
    expect(readProduceDirection(out.data)?.direction).toBe(`reference ${label}`);
  });
});
