/**
 * A Next route file may export only its handlers and its config, and each in the one form the guard tests can read:
 * `cross-site-writes` and `devices/every-route` look for `export const POST` or `export function POST` in
 * `src/app/api/.../route.ts`. A handler exported another way, or from another file, would be open and seen by neither.
 */
import { describe, it, expect } from 'vitest';
import { globSync, readFileSync } from 'node:fs';

const ALLOWED = new Set([
  'GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS',
  'dynamic', 'dynamicParams', 'revalidate', 'fetchCache', 'runtime', 'preferredRegion', 'maxDuration',
]);
/** What a file exports, comments stripped: the name, or the whole line of an export in any other form. */
const names = (source: string) => [...source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  .matchAll(/^[ \t]*export\b(?: (?:const|async function|function) ([A-Za-z0-9_]+))?.*$/gm)].map((m) => m[1] ?? m[0].trim());
const found = (pattern: string) => globSync(pattern).map((f) => f.replaceAll('\\', '/'));

describe('route files', () => {
  it('the scanner sees an exported helper, and a handler in a form the guard tests can not read', () => {
    expect(names('export const helper = 1;\nexport async function GET() {}')).toEqual(['helper', 'GET']);
    for (const line of ['export { POST };', "export { POST } from '@/lib/x';", "export * from '@/lib/x';", 'export const { POST } = all;', 'export let POST = run;', 'export default run;']) {
      expect(names(line)).toEqual([line]);
    }
  });

  it('export only handlers and route config, each by its own name', () => {
    const routes = found('src/app/api/**/route.ts');
    expect(routes.length).toBeGreaterThan(20);
    expect(routes.flatMap((f) => names(readFileSync(f, 'utf8')).filter((n) => !ALLOWED.has(n)).map((n) => `${f}: ${n}`))).toEqual([]);
  });

  it('are all src/app/api/.../route.ts: the guard tests and the host check of src/proxy.ts look nowhere else', () => {
    const routes = found('src/{app,pages}/**/route.{ts,tsx,js,jsx,mjs}').concat(found('src/pages/api/**/*'));
    expect(routes.filter((f) => !/^src\/app\/api\/.*route\.ts$/.test(f))).toEqual([]);
  });

  it('and no server action takes a request beside them', () => {
    const actions = found('src/{app,components,lib,hooks,stores}/**/*.{ts,tsx}').filter((f) => /^\s*['"]use server['"]/m.test(readFileSync(f, 'utf8')));
    expect(actions).toEqual([]);
  });
});
