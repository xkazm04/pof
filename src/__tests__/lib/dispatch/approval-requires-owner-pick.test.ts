import Database from 'better-sqlite3';
import { expect, it, vi } from 'vitest';
import type { Recipe } from '@pof-std/contracts';
import { createThought, reviewThought, submitPart } from '@/lib/dispatch/thoughtStore';

const recipe: Recipe = {
  format: 'pof.recipe/1', kind: 'character', title: 'Character', room: 'characters',
  parts: [{
    id: 'concept', title: 'Concept', gate: 'review',
    produces: [{ id: 'art', label: 'Art concept', type: 'image', pick: 2 }],
  }],
  apply: { gates: [] },
};

vi.mock('@/lib/dispatch/recipes', () => ({ gameRecipe: () => recipe }));

it('requires an owner pick, and takes none from the agent that submits', () => {
  const db = new Database(':memory:');
  try {
    const game = 'lanternfall';
    const opts = { db };
    const created = createThought(game, { kind: 'character', text: 'Design the market guard' }, opts);
    if (!created.ok) throw new Error(created.error);
    const { id } = created.data.thought;

    const submit = (picked?: string) => submitPart(game, {
      thoughtId: id, partIndex: 0,
      items: [{
        id: 'art', label: 'Art concept', type: 'image', ...(picked ? { picked } : {}),
        variants: [{ id: 'rusted', label: 'Rusted armor' }, { id: 'gilded', label: 'Gilded armor' }],
      }],
    }, opts);
    expect(submit('gilded')).toMatchObject({ ok: false, status: 400 });
    expect(submit().ok).toBe(true);
    const approve = { action: 'approve', partIndex: 0 } as const;
    expect(reviewThought(game, id, approve, opts)).toMatchObject({ ok: false, status: 409 });
    expect(reviewThought(game, id, { action: 'pick', partIndex: 0, itemId: 'art', variantId: 'rusted' }, opts).ok).toBe(true);
    expect(reviewThought(game, id, approve, opts).ok).toBe(true);
  } finally {
    db.close();
  }
});
