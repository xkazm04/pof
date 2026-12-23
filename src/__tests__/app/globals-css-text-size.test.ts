// @vitest-environment node
/**
 * A size class of the type scale must make a CSS rule. `text-2xs` was named under a theme key Tailwind 4
 * does not read, so every element that carried it took the size of whatever it stood in.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { compile } from '@tailwindcss/node';
import { describe, expect, it } from 'vitest';
import { TEXT_SCALE } from '@/lib/typography-scale';

const APP = join(process.cwd(), 'src', 'app');

async function cssFor(classes: string[]): Promise<string> {
  const compiler = await compile(readFileSync(join(APP, 'globals.css'), 'utf8'), { base: APP, onDependency: () => {} });
  return compiler.build(classes);
}
const rule = (css: string, cls: string) => new RegExp(`\\.${cls} \\{([^}]*)\\}`).exec(css)?.[1] ?? '';

describe('the type scale in the built CSS', () => {
  it('both sizes of TEXT_SCALE make a rule, and the small one is 10px', async () => {
    const css = await cssFor(Object.values(TEXT_SCALE));
    expect(rule(css, TEXT_SCALE.body)).toContain('font-size: var(--text-xs)');
    expect(rule(css, TEXT_SCALE.meta)).toContain('font-size: var(--text-2xs)');
    const values = [...css.matchAll(/--text-2xs:\s*([^;]+);/g)].map((m) => m[1].trim());
    expect(values).toEqual(['0.625rem']);
  });

  it('the experiment lab keeps the 10px size for badges and labels: sentences are 12px', () => {
    const dir = join(process.cwd(), 'src', 'components', 'experiment-lab');
    const small = readdirSync(dir).filter((f) => f.endsWith('.tsx')).flatMap((f) =>
      [...readFileSync(join(dir, f), 'utf8').matchAll(/<(\w+)[^>]*className="[^"]*\btext-2xs\b[^"]*"/g)].map((m) => m[1]));
    expect(small.length).toBeGreaterThan(0);
    expect(small.filter((tag) => tag === 'p' || tag === 'pre')).toEqual([]);
  });
});
