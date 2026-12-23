'use client';

/**
 * One image of an art round: the thumbnail (click for the large view), Keep / Drop toggles and a comment. A
 * draft that differs from the recorded verdict says so, so an unsent change never reads as saved.
 */
import { useId, useState } from 'react';
import { RoomButton } from '@/components/workroom/controls';
import type { ArtImage, ArtVerdict } from '@/lib/games/art/artTypes';
import { ART_COMMENT_MAX } from '@/lib/games/art/artTypes';
import type { ArtAnswer } from './artDraft';

const LABEL: Record<ArtVerdict, string> = { keep: 'Keep', drop: 'Drop' };

export function ArtVerdictToggles({ image, answer, onVerdict }: { image: ArtImage; answer: ArtAnswer | undefined; onVerdict: (v: ArtVerdict) => void }) {
  return (
    <div role="group" aria-label={`Verdict for ${image.image}`} style={{ display: 'flex', gap: 6 }}>
      {(['keep', 'drop'] as const).map((v) => (
        <RoomButton key={v} active={answer?.verdict === v} onClick={() => onVerdict(v)} testId={`art-${v}`}>{LABEL[v]}</RoomButton>
      ))}
    </div>
  );
}

export function ArtImageCard({ image, answer, onVerdict, onComment, onOpen }: {
  image: ArtImage; answer: ArtAnswer | undefined; onVerdict: (v: ArtVerdict) => void; onComment: (c: string) => void; onOpen: () => void;
}) {
  const commentId = useId();
  const [failed, setFailed] = useState(false);
  const changed = !!image.verdict && (image.verdict !== answer?.verdict || (image.comment ?? '').trim() !== (answer?.comment ?? '').trim());
  return (
    <figure data-testid="art-image" data-id={image.id}
      style={{ margin: 0, display: 'grid', gap: 6, alignContent: 'start', padding: 6, border: '1px solid var(--line)', borderRadius: 'var(--radius-s)', background: 'var(--surface)', minWidth: 0 }}>
      <button type="button" className="focus-ring" onClick={onOpen} aria-label={`View ${image.image} large`}
        style={{ padding: 0, border: 'none', background: 'var(--paper)', cursor: 'zoom-in', display: 'block', aspectRatio: '1 / 1', overflow: 'hidden' }}>
        {failed
          ? <span role="note" style={{ display: 'grid', placeItems: 'center', height: '100%', fontSize: 14, color: 'var(--ink-3)' }}>{image.image}: the file did not load</span>
          // eslint-disable-next-line @next/next/no-img-element -- a served local file, size unknown
          : <img src={image.url} alt={image.image} loading="lazy" onError={() => setFailed(true)} style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />}
      </button>
      <figcaption style={{ display: 'flex', justifyContent: 'space-between', gap: 6, fontSize: 14, color: 'var(--ink-3)', minWidth: 0 }}>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{image.image}{image.track ? ` · ${image.track}` : ''}</span>
        {changed && <span style={{ color: 'var(--partial-ink)', whiteSpace: 'nowrap' }}>changed</span>}
        {!changed && image.verdict && <span style={{ whiteSpace: 'nowrap' }}>recorded</span>}
      </figcaption>
      <ArtVerdictToggles image={image} answer={answer} onVerdict={onVerdict} />
      <label htmlFor={commentId} className="sr-only">Comment on {image.image}</label>
      <textarea id={commentId} className="focus-ring-inset" rows={1} placeholder="Comment (optional)" maxLength={ART_COMMENT_MAX}
        value={answer?.comment ?? ''} onChange={(e) => onComment(e.target.value)}
        style={{ width: '100%', boxSizing: 'border-box', resize: 'vertical', padding: '4px 6px', fontSize: 14, fontFamily: 'inherit', color: 'var(--ink)', background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 'var(--radius-s)' }} />
    </figure>
  );
}
