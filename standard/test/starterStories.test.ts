/** Detective and Survival ship no story check of their own. Every setup they offer is searched to the end here. */
import { validateGame, type Game } from '@pof-std/story-engine';
import { searchGameReadings } from '@pof-std/story-engine/gameSearch';
import { describe, expect, it } from 'vitest';
import { buildCase, theme as detective } from '../starters/detective/case.ts';
import { buildStory } from '../starters/survival/story.ts';
import { modes, readTheme } from '../starters/survival/theme.ts';

const SLOW = 120_000;

/** What a player could run into: a rule broken, a place with no way on, a scene, choice or ending never reached. */
function problems(game: Game): Record<string, unknown> {
  const found = validateGame(game);
  const { complete, stuck, unreached, neverOffered, endings } = searchGameReadings(game, { maxStates: 60_000 });
  const missed = game.screens.filter((s) => s.ending && !endings.some((e) => e.screenId === s.id)).map((s) => s.title);
  return { found, complete, stuck, unreached, neverOffered, missed };
}
const SOUND = { found: [], complete: true, stuck: [], unreached: [], neverOffered: [], missed: [] };

describe('detective', () => {
  it.each(detective.variants.map((v) => v.id))('case %s can be solved, lost and played out', (id) => {
    expect(problems(buildCase(detective.variants.find((v) => v.id === id)!))).toEqual(SOUND);
  }, SLOW);
});

describe('survival', () => {
  it.each(modes.flatMap((m) => [3, 4, 5].map((days) => [m.id, days] as const)))('%s over %i days reaches every ending', (mode, days) => {
    const theme = readTheme(mode);
    expect(problems(buildStory({ ...theme, goal: { ...theme.goal, days } }).game)).toEqual(SOUND);
  }, SLOW);

  it('notices an ending that was cut off', () => {
    const { game } = buildStory(readTheme());
    const lost = game.screens.filter((s) => s.ending).at(-1)!;
    const spare = { ...lost, id: 's-999', title: 'Cut off' };
    expect(problems({ ...game, screens: [...game.screens, spare] })).not.toEqual(SOUND);
  }, SLOW);
});
