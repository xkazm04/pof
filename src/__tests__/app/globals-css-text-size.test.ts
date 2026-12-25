// @vitest-environment node
/**
 * A size class of the type scale must make a CSS rule. `text-2xs` was named under a theme key Tailwind 4
 * does not read, so every element that carried it took the size of whatever it stood in.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compile } from '@tailwindcss/node';
import { describe, expect, it } from 'vitest';

const APP = join(process.cwd(), 'src', 'app');

/** The two sizes under the small text: descriptive copy stops at the 12px floor, dense metadata may be 10px. */
const TEXT_SCALE = { body: 'text-xs', meta: 'text-2xs' } as const;

async function cssFor(classes: string[]): Promise<string> {
  const compiler = await compile(readFileSync(join(APP, 'globals.css'), 'utf8'), { base: APP, onDependency: () => {} });
  return compiler.build(classes);
}
const rule = (css: string, cls: string) => new RegExp(`\\.${cls} \\{([^}]*)\\}`).exec(css)?.[1] ?? '';

describe('the type scale in the built CSS', () => {
  it('both sizes make a rule, and the small one is 10px', async () => {
    const css = await cssFor(Object.values(TEXT_SCALE));
    expect(rule(css, TEXT_SCALE.body)).toContain('font-size: var(--text-xs)');
    expect(rule(css, TEXT_SCALE.meta)).toContain('font-size: var(--text-2xs)');
    const values = [...css.matchAll(/--text-2xs:\s*([^;]+);/g)].map((m) => m[1].trim());
    expect(values).toEqual(['0.625rem']);
  });
});
