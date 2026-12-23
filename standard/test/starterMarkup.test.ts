/** What a starter's page tells a phone and a screen reader: it can be enlarged, and its panels say what they are. */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { Duel } from '../starters/mech/duel.ts';
import { loadTheme } from '../starters/mech/theme.ts';
import * as verdict from '../starters/mech/verdict.ts';

const ROOT = fileURLToPath(new URL('../starters/', import.meta.url));
const page = (id: string): string => readFileSync(join(ROOT, id, 'index.html'), 'utf8');
const folders = readdirSync(ROOT).filter((name) => statSync(join(ROOT, name)).isDirectory());

it('lets a player enlarge every starter', () => {
  expect(folders.filter((id) => /user-scalable\s*=\s*no|maximum-scale/.test(page(id)))).toEqual([]);
});

/** The panels that cover the game at a win, a loss, a pause or a pick, by the id of their title. */
const PANELS: Array<[string, string]> = [
  ['jrpg', 'heading'], ['platformer', 'outcome'], ['racing', 'result'], ['roguelite', 'headline'], ['roguelite', 'choose'],
  ['shooter', 'headline'], ['tactics', 'heading'],
];

it.each(PANELS)('%s names its %s panel as a dialog with a title', (id, title) => {
  const html = page(id);
  const dialogs = [...html.matchAll(/<\w+[^>]*role="dialog"[^>]*>/g)].map((m) => m[0]);
  expect(dialogs.some((tag) => tag.includes(`aria-labelledby="${title}"`))).toBe(true);
  expect(html).toMatch(new RegExp(`<\\w+[^>]*id="${title}"`));
});

// Heatbreak draws every word on a canvas, so the page needs a line of its own for a screen reader.
it('mech says a pause and the result of a duel in words', () => {
  const duel = new Duel(loadTheme());
  expect(verdict.spoken(duel, false)).toBe('');
  expect(verdict.spoken(duel, true)).toMatch(/^Paused/);
  const idle = { move: 0, jump: false, reload: false, shoot: false };
  duel.step({ ...idle, shoot: true });
  for (let i = 0; i < 60 * 240 && !duel.resultVisible; i++) duel.step(idle);
  expect(duel.resultVisible).toBe(true);
  expect(verdict.spoken(duel, false)).toMatch(new RegExp(`^${duel.theme.goal.defeat}\\. .+\\. Enter for a rematch\\.$`));
  expect(page('mech')).toMatch(/<p id="said" class="sr" role="status">/);
});
