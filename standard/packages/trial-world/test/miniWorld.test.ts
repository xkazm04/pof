/**
 * Heavy (POF_COOK_HEAVY=1 only): regenerating `mini` with the real `ktx` and the real kits gives the
 * committed miniature world's catalog, byte for byte.
 */
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEFAULT_KITS_ROOT, generateWorld, parseRecipe } from '../src/index.ts';

const HEAVY = process.env.POF_COOK_HEAVY === '1';
const FIXTURE = fileURLToPath(new URL('../../engine-world/test/fixtures/mini-world/', import.meta.url));
const RECIPE = fileURLToPath(new URL('../recipes/mini.json', import.meta.url));

describe.skipIf(!HEAVY)('the committed miniature world (heavy)', () => {
  it('regenerates to the same catalog with the real tool and kits', async () => {
    const recipe = parseRecipe(JSON.parse(readFileSync(RECIPE, 'utf8')));
    if (!recipe.ok) throw new Error(JSON.stringify(recipe.issues));
    const committed = JSON.parse(readFileSync(join(FIXTURE, 'world.json'), 'utf8')) as { catalog: { sha256: string } };
    const out = await mkdtemp(join(tmpdir(), 'pof-mini-heavy-'));
    try {
      const r = await generateWorld({ recipe: recipe.value, out, kitsRoot: process.env.POOF_KITS_ROOT ?? DEFAULT_KITS_ROOT });
      expect(r.gates.filter((f) => f.state === 'refuse')).toEqual([]);
      expect(r.catalogSha256).toBe(committed.catalog.sha256);
    } finally {
      await rm(out, { recursive: true, force: true });
    }
  }, 600_000);
});
