/**
 * Every page of the app is declared once (`@/lib/shell/surfaces`), so a crash names the right page. The routes are read from disk: a page added later is covered without editing a list.
 */
import { describe, it, expect, vi } from 'vitest';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const sent = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ redirect: sent }));

import StoryPage from '@/app/story/page';
import { SHELL_SURFACES } from '@/lib/shell/surfaces';

const APP_DIR = join(process.cwd(), 'src', 'app');
/** A page that only sends an old address on is no page to name. */
const shows = (file: string) => existsSync(file) && !/\bredirect\(/.test(readFileSync(file, 'utf8'));
const hasPage = (dir: string) => readdirSync(dir, { withFileTypes: true }).some((entry): boolean =>
  entry.isDirectory() ? hasPage(join(dir, entry.name)) : entry.name === 'page.tsx' && shows(join(dir, entry.name)));
const routesOnDisk = () => ['/', ...readdirSync(APP_DIR, { withFileTypes: true })
  .filter((d) => d.isDirectory() && !d.name.startsWith('_') && d.name !== 'api' && hasPage(join(APP_DIR, d.name)))
  .map((d) => `/${d.name}`)];

describe('the list of pages', () => {
  it('is exactly the pages on disk', () => {
    expect(SHELL_SURFACES.map((s) => s.route).sort()).toEqual(routesOnDisk().sort());
  });
});

it('the old story address goes to the Story map of that game, else to the plan', async () => {
  const to = async (query: Record<string, string>) => {
    await StoryPage({ searchParams: Promise.resolve(query) }).catch(() => {});
    return sent.mock.lastCall?.[0];
  };
  expect(await to({ g: 'glass-ferry', from: 'acts' })).toBe('/?g=glass-ferry&at=story-map');
  expect([await to({}), await to({ g: '../x' })]).toEqual(['/', '/']);
});
