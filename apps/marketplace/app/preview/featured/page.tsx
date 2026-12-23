// `/preview/featured/`: stage B, the first collection (a preview with sample games). Server-rendered first
// screen; the poster is a client island. See src/shelf.
import type { Metadata } from 'next';
import { pageMeta, SAMPLES_ONLY, shelfTitle } from '@m/content/meta';
import { getStageB } from '@m/data/load';
import { BackCover } from '@m/shelf/BackCover';
import { toShelfGame } from '@m/shelf/data';
import { EarnBand } from '@m/shelf/preview/EarnBand';
import { Poster } from '@m/shelf/preview/Poster';
import { ShelfPage } from '@m/shelf/ShelfPage';

export const metadata: Metadata = {
  ...SAMPLES_ONLY,
  ...pageMeta({
    title: shelfTitle('First collection, sample games'),
    description: 'A preview of the first collection on Poof: nine invented sample games, and how a real game will earn its place there.',
  }),
};

export default function PreviewFeatured() {
  const first = getStageB().filter((g) => g.certificate.state === 'gated').map(toShelfGame);
  const ids = first.map((g) => g.id);
  return (
    <ShelfPage stage="B" view="home" games={first}>
      <div className="first-screen">
        <Poster ids={ids} />
      </div>
      <EarnBand sampleId={ids[0] ?? 'g000'} />
      <BackCover stage="B" />
    </ShelfPage>
  );
}
