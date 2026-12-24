'use client';

/** `/art?g=<game>&from=<floor place>`: the old art rounds, to look at. Pictures are judged in the Hall. */
import { Workroom, type WorkroomFrame } from '@/components/workroom/Workroom';
import { floorHref } from '@/lib/floor/url';
import { ArtRoom } from './artRoom';

export function ArtPage({ frame, dataId, reason }: {
  frame: WorkroomFrame;
  /** The id the rounds are kept under; null with a `reason`. */
  dataId: string | null; reason: string | null;
}) {
  return (
    <Workroom frame={frame} name="Art" reason={reason}>
      {dataId && frame.gameId && (
        <div style={{ display: 'grid', gap: 12, minWidth: 0 }}>
          <p data-testid="art-what" style={{ margin: 0, color: 'var(--ink-3)' }}>
            Old picture rounds, to look at. Pictures are now judged in{' '}
            <a className="focus-ring" href={floorHref({ gameId: frame.gameId, at: { layer: 'hall' } })} style={{ color: 'var(--accent)', textDecoration: 'underline' }}>
              the Hall
            </a>.
          </p>
          <ArtRoom gameId={dataId} />
        </div>
      )}
    </Workroom>
  );
}
