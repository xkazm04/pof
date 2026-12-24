/**
 * A game's `pof.theme/1` as CSS variables for a server-rendered page, so it is painted in the game's look from the
 * first frame. The same rule as `applyTheme` (`@/components/floor/tokens/applyTheme`): known tokens only, and a value
 * the contract refuses is left out.
 */
import type { PofTheme } from '@pof-std/contracts';
import { FLOOR_THEME_TOKEN_NAMES, themeValueProblem } from '@pof-std/contracts/plain';

export type ThemeStyle = Readonly<Record<`--${string}`, string>>;

const KNOWN: ReadonlySet<string> = new Set(FLOOR_THEME_TOKEN_NAMES);

export function themeStyle(theme: PofTheme | null): ThemeStyle | null {
  if (!theme) return null;
  return Object.fromEntries(Object.entries(theme.tokens).filter(([n, v]) => KNOWN.has(n) && themeValueProblem(v) === null).map(([n, v]) => [`--${n}`, v]));
}
