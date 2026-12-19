import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RecipeSchema, THOUGHT_KINDS } from '@pof-std/contracts';
import { DEFAULT_KNOWHOW_ROOT } from '@pof-std/knowhow';

const DIR = join(DEFAULT_KNOWHOW_ROOT, 'recipes');
const files = readdirSync(DIR).filter((f) => f.endsWith('.json')).sort();

describe('the shipped recipes (pof.recipe/1)', () => {
  it('ships one default per kind except other', () => {
    expect(files).toEqual(THOUGHT_KINDS.filter((k) => k !== 'other').map((k) => `${k}.json`).sort());
  });

  it.each(files)('%s parses, names its own kind and ships no gates', (file) => {
    const r = RecipeSchema.safeParse(JSON.parse(readFileSync(join(DIR, file), 'utf8')));
    expect(r.success ? [] : r.error.issues).toEqual([]);
    if (!r.success) return;
    expect(`${r.data.kind}.json`).toBe(file);
    expect(r.data.apply.gates).toEqual([]);
    expect(r.data.parts[r.data.parts.length - 1].gate).toBe('review');
  });
});
