/**
 * Every page of the app is declared once (`@/lib/shell/surfaces`), so a crash names the right page, and every page but
 * the first leads back to it. The routes are read from disk: a page added later is covered without editing a list.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('@/components/story/StoryMap', () => ({ StoryMap: () => <div data-testid="story-map" /> }));

import StoryPage from '@/app/story/page';
import { HOME_RETURN, SHELL_SURFACES } from '@/lib/shell/surfaces';

const APP_DIR = join(process.cwd(), 'src', 'app');
const routesOnDisk = () => ['/', ...readdirSync(APP_DIR, { withFileTypes: true })
  .filter((d) => d.isDirectory() && !d.name.startsWith('_') && d.name !== 'api' && existsSync(join(APP_DIR, d.name, 'page.tsx')))
  .map((d) => `/${d.name}`)];

afterEach(cleanup);

describe('the list of pages', () => {
  it('is exactly the pages on disk', () => {
    expect(SHELL_SURFACES.map((s) => s.route).sort()).toEqual(routesOnDisk().sort());
  });
  it('has one start page, and a reason for every page that is not offered', () => {
    expect(SHELL_SURFACES.filter((s) => s.isHome).map((s) => s.route)).toEqual(['/']);
    for (const s of SHELL_SURFACES) if (!s.navigable) expect(s.unlistedReason, `${s.route} has no reason`).toBeTruthy();
  });
});

it('the story map leads back to the start page, in the words the owner knows', async () => {
  const { container } = render(await StoryPage({ searchParams: Promise.resolve({}) }));
  const back = container.querySelector(`a[aria-label="${HOME_RETURN.ariaLabel}"]`);
  expect([back?.getAttribute('href'), back?.textContent]).toEqual(['/', '← Back to Poof']);
});
