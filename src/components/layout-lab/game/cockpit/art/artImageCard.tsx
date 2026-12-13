'use client';

/**
 * One image of an art round: the thumbnail (click for the large view), Keep / Drop toggles and a comment. A
 * draft that differs from the recorded verdict says so, so an unsent change never reads as saved.
 */
import { useId, useState } from 'react';
import { Button } from '@/components/layout-lab/ui/Button';
import type { ArtImage, ArtVerdict } from '@/lib/games/art/artTypes';
import { ART_COMMENT_MAX } from '@/lib/games/art/artTypes';
import type { ArtAnswer } from './artDraft';

const LABEL: Record<ArtVerdict, string> = { keep: 'Keep', drop: 'Drop' };

export function ArtVerdictToggles({ image, answer, onVerdict }: { image: ArtImage; answer: ArtAnswer | undefined; onVerdict: (v: ArtVerdict) => void }) {
  return (
    <div role="group" aria-label={`Verdict for ${image.image}`} style={{ display: 'flex', gap: 'var(--lab-s2)' }}>
      {(['keep', 'drop'] as const).map((v) => (
        <Button key={v} active={answer?.verdict === v} onClick={() => onVerdict(v)} data-testid={`art-${v}`}>{LABEL[v]}</Button>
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
      style={{ margin: 0, display: 'grid', gap: 'var(--lab-s2)', alignContent: 'start', padding: 'var(--lab-s2)', border: '1px solid var(--lab-line)', borderRadius: 'var(--lab-r-sm)', background: 'var(--lab-panel)', minWidth: 0 }}>
      <button type="button" className="focus-ring" onClick={onOpen} aria-label={`View ${image.image} large`}
        style={{ padding: 0, border: 'none', background: 'var(--lab-bg)', cursor: 'zoom-in', display: 'block', aspectRatio: '1 / 1', overflow: 'hidden' }}>
        {failed
          ? <span role="note" style={{ display: 'grid', placeItems: 'center', height: '100%', fontSize: 'var(--lab-fs-xs)', color: 'var(--lab-muted)' }}>{image.image}: the file did not load</span>
          // eslint-disable-next-line @next/next/no-img-element -- a served local file, size unknown
          : <img src={image.url} alt={image.image} loading="lazy" onError={() => setFailed(true)} style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />}
      </button>
      <figcaption style={{ display: 'flex', justifyContent: 'space-between', gap: 'var(--lab-s2)', fontSize: 'var(--lab-fs-xs)', color: 'var(--lab-muted)', minWidth: 0 }}>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{image.image}{image.track ? ` · ${image.track}` : ''}</span>
        {changed && <span style={{ color: 'var(--lab-warn)', whiteSpace: 'nowrap' }}>changed</span>}
        {!changed && image.verdict && <span style={{ whiteSpace: 'nowrap' }}>recorded</span>}
      </figcaption>
      <ArtVerdictToggles image={image} answer={answer} onVerdict={onVerdict} />
      <label htmlFor={commentId} className="sr-only">Comment on {image.image}</label>
      <textarea id={commentId} className="focus-ring-inset" rows={1} placeholder="Comment (optional)" maxLength={ART_COMMENT_MAX}
        value={answer?.comment ?? ''} onChange={(e) => onComment(e.target.value)}
        style={{ width: '100%', boxSizing: 'border-box', resize: 'vertical', padding: 'var(--lab-s1) var(--lab-s2)', fontSize: 'var(--lab-fs-xs)', fontFamily: 'var(--lab-font-body)', color: 'var(--lab-ink-deep)', background: 'var(--lab-bg)', border: '1px solid var(--lab-line)', borderRadius: 'var(--lab-r-sm)' }} />
    </figure>
  );
}
