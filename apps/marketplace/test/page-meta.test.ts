// Every page names itself: a title without the dashes the house style bans, a description of its own, and the text a
// shared link shows. A preview picture only once the site has an address (POOF_SITE_URL).
import type { Metadata } from 'next';
import { describe, expect, it, vi } from 'vitest';
import { getGenres } from '@m/data/load';

// Only the metadata is read here; the pages' client islands and fonts are not rendered.
vi.mock('@m/fonts', () => ({ fontVariables: '' }));

type PageModule = { metadata?: Metadata; generateMetadata?: (p: { params: Promise<Record<string, string>> }) => Promise<Metadata> };

async function allPages(): Promise<{ route: string; meta: Metadata }[]> {
  const out: { route: string; meta: Metadata }[] = [];
  const add = async (route: string, load: Promise<unknown>, params: Record<string, string> = {}) => {
    const m = (await load) as PageModule;
    const meta = m.generateMetadata ? await m.generateMetadata({ params: Promise.resolve(params) }) : m.metadata;
    out.push({ route, meta: meta ?? {} });
  };
  await add('/', import('../app/page'));
  await add('/showcase/', import('../app/showcase/page'));
  await add('/preview/featured/', import('../app/preview/featured/page'));
  await add('/preview/browse/', import('../app/preview/browse/page'));
  await add('/what-poof-does/', import('../app/what-poof-does/page'));
  await add('/what-poof-does/phone/', import('../app/what-poof-does/phone/page'));
  for (const framework of ['decision-story', 'web-action']) await add(`/make/${framework}/`, import('../app/make/[framework]/page'), { framework });
  for (const g of getGenres()) await add(`/make/${g.framework}/${g.id}/`, import('../app/make/[framework]/[genre]/page'), { framework: g.framework, genre: g.id });
  return out;
}

const titleOf = (m: Metadata) => (typeof m.title === 'string' ? m.title : ((m.title as { absolute?: string } | undefined)?.absolute ?? ''));

describe('page metadata', () => {
  it('gives all 24 pages a title and a description of their own', async () => {
    const pages = await allPages();
    expect(pages).toHaveLength(24);
    for (const { route, meta } of pages) {
      expect(titleOf(meta), route).not.toBe('');
      expect(titleOf(meta), route).not.toMatch(/—/);
      expect(meta.description ?? '', route).toMatch(/^.{40,220}$/);
      expect(meta.description, route).not.toMatch(/—|undefined/);
    }
    // The two "What Poof does" pages are one story on two devices; everything else differs.
    expect(new Set(pages.map((p) => p.meta.description)).size).toBe(24);
  });

  it('puts the same words in a shared link, and no picture while the site has no address', async () => {
    for (const { route, meta } of await allPages()) {
      expect(meta.openGraph?.title, route).toBe(titleOf(meta));
      expect(meta.openGraph?.description, route).toBe(meta.description);
      expect(meta.openGraph?.images, route).toBeUndefined();
    }
  });

  it('keeps the pages of invented games out of search results, and only those', async () => {
    const hidden = (await allPages()).filter((p) => (p.meta.robots as { index?: boolean } | undefined)?.index === false).map((p) => p.route);
    expect(hidden).toEqual(['/preview/featured/', '/preview/browse/']);
  });

  it('adds the picture once POOF_SITE_URL is set, and refuses a broken address', async () => {
    const { pageMeta, siteUrl } = await import('@m/content/meta');
    const words = { title: 'T', description: 'D', image: { src: '/art/shelf/story.webp', alt: 'A' } };
    const live = pageMeta(words, { POOF_SITE_URL: 'https://example.org' });
    expect(live.openGraph?.images).toEqual([{ url: '/art/shelf/story.webp', alt: 'A' }]);
    expect(pageMeta(words, {}).openGraph?.images).toBeUndefined();
    expect(siteUrl({ POOF_SITE_URL: 'https://example.org' })?.origin).toBe('https://example.org');
    expect(siteUrl({})).toBeUndefined();
    expect(() => siteUrl({ POOF_SITE_URL: 'example' })).toThrow();
    expect(() => siteUrl({ POOF_SITE_URL: 'ftp://example.org' })).toThrow(/not a web address/);
  });
});
