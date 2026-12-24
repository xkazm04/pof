/**
 * Every page of the app is declared once (`@/lib/shell/surfaces`), so a crash names the right page, and every page but
 * the first leads back to it. The routes are read from disk: a page added later is covered without editing a list.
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
const routesOnDisk = () => ['/', ...readdirSync(APP_DIR, { withFileTypes: true })
  .filter((d) => d.isDirectory() && !d.name.startsWith('_') && d.name !== 'api' && shows(join(APP_DIR, d.name, 'page.tsx')))
  .map((d) => `/${d.name}`)];

describe('the list of pages', () => {
  it('is exactly the pages on disk', () => {
    expect(SHELL_SURFACES.map((s) => s.route).sort()).toEqual(routesOnDisk().sort());
  });
  it('has one start page, and a reason for every page that is not offered', () => {
    expect(SHELL_SURFACES.filter((s) => s.isHome).map((s) => s.route)).toEqual(['/']);
    for (const s of SHELL_SURFACES) if (!s.navigable) expect(s.unlistedReason, `${s.route} has no reason`).toBeTruthy();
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
