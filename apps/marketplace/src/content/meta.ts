// What a page is called in a browser tab, a search result and a shared link, built in one place so no page goes
// without a description of its own.
//
// Link previews need absolute picture addresses, and the site's address is not decided yet. Set POOF_SITE_URL when the
// site has one (`POOF_SITE_URL=https://example.org npm run build`): the pages then carry a preview picture. Without it
// they carry the title and the text only, never a picture on an address that does not exist.
import type { Metadata } from 'next';

type Env = Readonly<Record<string, string | undefined>>;

/** The site's public address, or `undefined` while it has none. An unusable value fails the build. */
export function siteUrl(env: Env = process.env): URL | undefined {
  const raw = env.POOF_SITE_URL?.trim();
  if (!raw) return undefined;
  const url = new URL(raw);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error(`POOF_SITE_URL is not a web address: ${raw}`);
  return url;
}

export interface PageWords {
  /** The full title, as the tab shows it. */
  readonly title: string;
  /** One or two plain sentences for someone who has never heard of Poof. */
  readonly description: string;
  /** The preview picture, as served (`/art/...`), and what it shows. */
  readonly image?: { readonly src: string; readonly alt: string };
}

/** The shelf's page titles: `Poof! · Racing`. */
export const shelfTitle = (name: string): string => `Poof! · ${name}`;

/** For the preview pages: their games are invented, so a search engine must not list them as games to play. */
export const SAMPLES_ONLY: Metadata = { robots: { index: false, follow: true } };

export function pageMeta({ title, description, image }: PageWords, env: Env = process.env): Metadata {
  const pictured = !!image && !!siteUrl(env);
  const images = pictured ? { images: [{ url: image.src, alt: image.alt }] } : {};
  return {
    title: { absolute: title },
    description,
    openGraph: { type: 'website', siteName: 'Poof', title, description, ...images },
    twitter: { card: pictured ? 'summary_large_image' : 'summary', title, description, ...images },
  };
}
