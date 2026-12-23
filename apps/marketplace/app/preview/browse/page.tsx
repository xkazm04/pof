// `/preview/browse/`: stage C, the store and the genre wall (a preview with 240 sample games). The store is a
// client island, server-rendered with its first 24 results. See src/shelf.
/* eslint-disable @next/next/no-img-element -- static export (images.unoptimized); art is pre-sized by scripts/import-art.mjs */
import type { Metadata } from 'next';
import { pageMeta, SAMPLES_ONLY, shelfTitle } from '@m/content/meta';
import { ShelfLink } from '@m/shelf/runtime/ShelfLink';
import { BackCover } from '@m/shelf/BackCover';
import { shelfArtSet, storeGames } from '@m/shelf/data';
import { Icon } from '@m/shelf/icons';
import { Store } from '@m/shelf/preview/store/Store';
import { duoPanels, ShelfPage } from '@m/shelf/ShelfPage';

export const metadata: Metadata = {
  ...SAMPLES_ONLY,
  ...pageMeta({
    title: shelfTitle('Store preview, sample games'),
    description: 'A preview of the Poof store, filled with 240 invented sample games: filter by genre, length, audience and use of AI.',
  }),
};

export default function PreviewBrowse() {
  return (
    <ShelfPage stage="C" view="home" games={storeGames()}>
      <Store panels={duoPanels(['', ''])} />
      <section className="shelf-band" data-reveal>
        <img src="/art/shelf/shelf.webp" srcSet={shelfArtSet('shelf')} sizes="(min-width:761px) 46vw, 66vw" alt="" loading="lazy" />
        <div>
          <span className="stamp now">Samples</span>
          <h2>Every game on this shelf is a sample</h2>
          <p>They show how the store will read once real games pass certification. There are no prices, ratings or play counts here, because none exist yet.</p>
          <ShelfLink className="primary as-btn" href="/" data-turn="stage">
            Make the first real one <Icon name="right" />
          </ShelfLink>
        </div>
      </section>
      <BackCover stage="C" />
    </ShelfPage>
  );
}
