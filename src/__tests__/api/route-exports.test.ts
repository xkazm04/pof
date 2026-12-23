/** A Next route file may export only its handlers and its config. Read from every route's source, comments stripped, so a helper exported from one is caught. */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const API = 'src/app/api';
const ALLOWED = new Set([
  'GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS',
  'dynamic', 'dynamicParams', 'revalidate', 'fetchCache', 'runtime', 'preferredRegion', 'maxDuration',
]);
const names = (source: string) => [...source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  .matchAll(/^export\s+(?:async\s+)?(?:const|let|function)\s+([A-Za-z0-9_]+)/gm)].map((m) => m[1]);

describe('route files', () => {
  it('the scanner sees an exported helper', () => {
    expect(names('export const helper = 1;\nexport async function GET() {}')).toEqual(['helper', 'GET']);
  });
  it('export only handlers and route config', () => {
    const routes = readdirSync(API, { recursive: true, encoding: 'utf8' }).filter((f) => /(^|[\\/])route\.ts$/.test(f));
    expect(routes.length).toBeGreaterThan(20);
    expect(routes.flatMap((f) => names(readFileSync(join(API, f), 'utf8')).filter((n) => !ALLOWED.has(n)).map((n) => `${f}: ${n}`))).toEqual([]);
  });
});
