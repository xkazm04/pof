// `/preview/featured/`: stage B, the first collection (a preview with sample games). Server-rendered first
// screen; the poster is a client island. See src/shelf.
import type { Metadata } from 'next';
import { getStageB } from '@m/data/load';
import { BackCover } from '@m/shelf/BackCover';
import { toShelfGame } from '@m/shelf/data';
import { EarnBand } from '@m/shelf/preview/EarnBand';
import { Poster } from '@m/shelf/preview/Poster';
import { ShelfPage } from '@m/shelf/ShelfPage';

export const metadata: Metadata = { title: { absolute: 'Poof! — First collection · Samples' } };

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
