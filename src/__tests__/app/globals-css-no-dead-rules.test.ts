/** A class or animation in globals.css that no source file names is sent to every page for nothing. */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join(process.cwd(), 'src');
const css = readFileSync(join(SRC, 'app', 'globals.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

function sources(dir: string): string {
  return readdirSync(dir, { withFileTypes: true }).map((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return e.name === '__tests__' ? '' : sources(p);
    return /\.(tsx?|css)$/.test(e.name) && e.name !== 'globals.css' ? readFileSync(p, 'utf8') : '';
  }).join('\n');
}
const code = sources(SRC);

/** Built at runtime: `md-h${level}` in components/ui/MarkdownProse. */
const COMPOSED = [/^md-h[1-3]$/];
/** The focus ring for an element that sets its own box-shadow: kept on offer though nothing needs it today. */
const KEPT = ['focus-ring-outline'];

describe('globals.css', () => {
  it('has no class that no source file names', () => {
    const classes = [...new Set([...css.matchAll(/(?<![\w\])"-])\.(-?[a-zA-Z_][\w-]*)/g)].map((m) => m[1]))];
    expect(classes.length).toBeGreaterThan(10);
    expect(classes.filter((c) => !code.includes(c) && !KEPT.includes(c) && !COMPOSED.some((r) => r.test(c)))).toEqual([]);
  });

  it('has no animation that nothing plays', () => {
    const names = [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]);
    const rest = css.replace(/@keyframes\s+[\w-]+/g, '') + code;
    expect(names.filter((n) => !rest.includes(n))).toEqual([]);
  });
});
