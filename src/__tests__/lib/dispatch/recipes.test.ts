import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { RecipeSchema, type Recipe, type ThoughtKind } from '@pof-std/contracts';
import {
  defaultRecipe, defaultRecipePath, gameRecipe, gameRecipePath, recipeFor, saveGameRecipe, validateRecipe,
} from '@/lib/dispatch/recipes';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const KINDS: ThoughtKind[] = ['character', 'quest', 'gameplay', 'device'];
const temps: string[] = [];
afterEach(() => {
  while (temps.length > 0) fs.rmSync(temps.pop()!, { recursive: true, force: true });
});
function tempGame(): string {
  const dir = makeTempDir('pof-recipes-');
  temps.push(dir);
  return dir;
}
function depsFor(root: string | null) {
  return { gameRoot: () => root };
}
function fitted(kind: ThoughtKind = 'character'): Recipe {
  const base = defaultRecipe(kind);
  if (!base) throw new Error(`no default for ${kind}`);
  return { ...base, title: 'Fitted to the game', apply: { gates: ['npm test'] } };
}

describe('default recipes', () => {
  it.each(KINDS)('%s parses with RecipeSchema and ends in review', (kind) => {
    const raw = JSON.parse(fs.readFileSync(defaultRecipePath(kind), 'utf8'));
    expect(RecipeSchema.safeParse(raw).success).toBe(true);
    const r = defaultRecipe(kind);
    expect(r?.kind).toBe(kind);
    expect(r?.parts[r.parts.length - 1].gate).toBe('review');
    expect(r?.apply.gates).toEqual([]);
  });

  it('every brief is one line and names no game', () => {
    for (const kind of KINDS) {
      for (const part of defaultRecipe(kind)!.parts) {
        for (const item of part.produces) {
          expect(item.brief, `${kind}/${part.id}/${item.id}`).toBeTruthy();
          expect(item.brief!.includes('\n')).toBe(false);
          expect(/gtai|rivet|godot|unreal/i.test(item.brief!)).toBe(false);
        }
      }
    }
  });

  it('the character concept asks the owner to pick from three art concepts', () => {
    const art = defaultRecipe('character')!.parts[0].produces.find((p) => p.id === 'art-concept');
    expect(art?.type).toBe('image');
    expect(art?.pick).toBe(3);
  });

  it('other has no default', () => {
    expect(defaultRecipe('other')).toBeNull();
  });
});

describe('game recipes', () => {
  it('a game with no saved recipe has none, and recipeFor falls back to the default', () => {
    const deps = depsFor(tempGame());
    expect(gameRecipe('g1', 'quest', deps)).toBeNull();
    const pick = recipeFor('g1', 'quest', deps);
    expect(pick.source).toBe('default');
  });

  it('save then reload round-trips, and the game recipe wins over the default', () => {
    const root = tempGame();
    const deps = depsFor(root);
    const recipe = fitted('character');
    const saved = saveGameRecipe('g1', recipe, deps);
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.data.path).toBe(path.join(root, 'poof', 'recipes', 'character.json'));
    expect(fs.readFileSync(saved.data.path, 'utf8')).toContain('\n  "format": "pof.recipe/1"');
    expect(gameRecipe('g1', 'character', deps)).toEqual(recipe);
    const pick = recipeFor('g1', 'character', deps);
    expect(pick.source).toBe('game');
    if (pick.source === 'game') expect(pick.recipe.title).toBe('Fitted to the game');
  });

  it('refuses a recipe that fails the schema and writes nothing', () => {
    const root = tempGame();
    const bad = { ...fitted('quest'), parts: fitted('quest').parts.map((p) => ({ ...p, gate: 'auto' as const })) };
    const r = saveGameRecipe('g1', bad, depsFor(root));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/last part must end in the owner's review/);
    expect(fs.existsSync(path.join(root, 'poof'))).toBe(false);
    expect(validateRecipe({ format: 'pof.recipe/2' }).ok).toBe(false);
  });

  it('a broken or mismatched game file is ignored, not thrown', () => {
    const root = tempGame();
    const dir = path.join(root, 'poof', 'recipes');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'quest.json'), '{ not json');
    fs.writeFileSync(path.join(dir, 'device.json'), JSON.stringify(fitted('gameplay')));
    expect(gameRecipe('g1', 'quest', depsFor(root))).toBeNull();
    expect(gameRecipe('g1', 'device', depsFor(root))).toBeNull();
    expect(recipeFor('g1', 'device', depsFor(root)).source).toBe('default');
  });

  it('an unbound game cannot save and names why', () => {
    expect(gameRecipePath('nope-game', 'quest', depsFor(null)).ok).toBe(false);
    const r = saveGameRecipe('nope-game', fitted('quest'), depsFor(null));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/no game root for nope-game/);
  });
});
