/**
 * Applies a game's `pof.theme/1` to the Floor Plan root at runtime: each layer-1 token the theme sets becomes a CSS
 * variable on the element (overriding the universal value from `tokens.generated.css`); layer 2 recomputes from it,
 * so a theme needs no CSS of its own. `null` = the universal theme. Returns the undo.
 *
 * Values were validated by the contract (`PofThemeSchema`): one CSS value each, no remote `url()`. A value that fails
 * `themeValueProblem` here anyway (a hand-built object) is skipped, never applied.
 */
import type { PofTheme } from '@pof-std/contracts';
import { FLOOR_THEME_TOKEN_NAMES, themeValueProblem } from '@pof-std/contracts/plain';
import { FLOOR_THEME_ATTR } from './tokens';

const KNOWN: ReadonlySet<string> = new Set(FLOOR_THEME_TOKEN_NAMES);

export function applyTheme(theme: PofTheme | null, el: HTMLElement): () => void {
  const set: string[] = [];
  if (theme) {
    for (const [name, value] of Object.entries(theme.tokens)) {
      if (!KNOWN.has(name) || themeValueProblem(value) !== null) continue;
      el.style.setProperty(`--${name}`, value);
      set.push(`--${name}`);
    }
  }
  el.setAttribute(FLOOR_THEME_ATTR, theme ? theme.art?.set ?? 'game' : 'universal');
  if (theme?.art) el.dataset.artSet = theme.art.set;
  else delete el.dataset.artSet;
  return () => {
    for (const p of set) el.style.removeProperty(p);
    el.setAttribute(FLOOR_THEME_ATTR, 'universal');
    delete el.dataset.artSet;
  };
}
