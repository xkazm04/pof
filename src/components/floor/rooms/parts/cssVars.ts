import type { CSSProperties } from 'react';

/** Custom properties as an inline style (`--units`, `--template`): the one place the room casts a style object. */
export function cssVars(vars: Readonly<Record<`--${string}`, string | number>>): CSSProperties {
  return vars as CSSProperties;
}
