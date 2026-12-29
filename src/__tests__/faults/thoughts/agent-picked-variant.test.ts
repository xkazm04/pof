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

it('requires an owner pick even when the submitted item already names a picked variant', () => {
  const db = new Database(':memory:');
  try {
    const game = 'lanternfall';
    const opts = { db };
    const created = createThought(game, { kind: 'character', text: 'Design the market guard' }, opts);
    if (!created.ok) throw new Error(created.error);
    const { id } = created.data.thought;

    submitPart(game, {
      thoughtId: id, partIndex: 0,
      items: [{
        id: 'art', label: 'Art concept', type: 'image', picked: 'gilded',
        variants: [{ id: 'rusted', label: 'Rusted armor' }, { id: 'gilded', label: 'Gilded armor' }],
      }],
    }, opts);

    const approval = reviewThought(game, id, { action: 'approve', partIndex: 0 }, opts);
    expect(approval.ok).toBe(false);
  } finally {
    db.close();
  }
});
