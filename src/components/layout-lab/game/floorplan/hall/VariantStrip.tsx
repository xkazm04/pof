'use client';

/**
 * An open decision's live round from the Decision Studio, as a strip of up to six tiles (the image or a kind glyph,
 * the label, the summary clipped). A tile opens the variant in the third layer (`FpModal`): the image large or the
 * spike live in a scripts-only frame (`SpikeFrame`, the one /decide draws), the summary as text, and two actions.
 * **Pick this** posts the very body /decide sends for a pick with no note (`postSubmit`: a fresh page token as
 * `x-poof-gate`), disabled while it is in flight; on success the media is read again (the status follows through its
 * own stream). **Open in Decide** goes to /decide on that decision.
 *
 * `DecisionMedia` picks what a decision shows: the winning variant (`StudioThumb`) when the exploration is picked, the
 * strip while it explores, nothing without an exploration. In a row (`sm`) a text pick draws nothing: the row's answer
 * already says it, and a chip per row would double every list.
 */
import { useRef, useState } from 'react';
import { ExternalLink, FileText, Image as ImageIcon, Play, Star } from 'lucide-react';
import type { DimensionMedia, MediaItem } from '@/lib/decision-studio/media';
import { decideUrls, postSubmit } from '@/components/decide/api';
import { Inline, plainInline } from '@/components/decide/inlineMarkdown';
import { BodyBlocks } from '@/components/decide/OptionText';
import { SpikeFrame } from '@/components/decide/VariantMedia';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import { FpModal } from '../production/FpModal';
import { StudioThumb } from './StudioThumb';
import '../floorplan-studio.css';

export const STRIP_MAX = 6;

const KIND_ICON = { text: FileText, image: ImageIcon, spike: Play } as const;

function TileFace({ v }: { v: MediaItem }) {
  const Icon = KIND_ICON[v.kind];
  return v.thumb
    // eslint-disable-next-line @next/next/no-img-element -- a Studio file served by the file route
    ? <img className="fp-vtile-img" src={v.thumb} alt="" loading="lazy" />
    : <span className="fp-vtile-icon" data-kind={v.kind}><Icon size={18} aria-hidden /></span>;
}

function VariantDialog({ gameId, dimension, name, explorationId, v, onClose, onPicked }: {
  gameId: string; dimension: string; name: string; explorationId: string; v: MediaItem; onClose: () => void; onPicked: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const pick = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    const r = await postSubmit(gameId, { explorationId, verdicts: [], pickVariantId: v.variantId });
    inFlight.current = false;
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    onPicked();
  };
  return (
    <FpModal open onClose={onClose} title={`${name}: variant ${v.label}`} wide>
      <div className="fp-vdialog" data-testid="fp-variant-dialog" data-kind={v.kind}>
        {v.kind === 'spike' && v.entry ? (
          <div className="fp-vdialog-spike"><SpikeFrame src={v.entry} label={v.label} /></div>
        ) : v.thumb ? (
          // eslint-disable-next-line @next/next/no-img-element -- a Studio file served by the file route
          <img className="fp-vdialog-img" src={v.thumb} alt={`Variant ${v.label}: ${plainInline(v.summary)}`} />
        ) : null}
        <BodyBlocks body={v.summary} className="fp-vdialog-text" label={`Variant ${v.label}, summary`} />
        <div className="fp-vdialog-actions">
          <button type="button" className="fp-btn fp-btn-primary focus-ring" disabled={busy} onClick={() => { void pick(); }}>
            {busy ? 'Sending…' : 'Pick this'}
          </button>
          <a className="fp-btn focus-ring" href={decideUrls.decide(gameId, dimension)}>Open in Decide<ExternalLink size={14} aria-hidden /></a>
        </div>
        {error && <InlineErrorRetry message={error} onRetry={() => { void pick(); }} onDismiss={() => setError(null)} />}
      </div>
    </FpModal>
  );
}

export function VariantStrip({ gameId, dimension, name, media, compact = false, onPicked }: {
  gameId: string; dimension: string; name: string; media: DimensionMedia; compact?: boolean; onPicked: () => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const round = media.current;
  if (!round || round.variants.length === 0) return null;
  const shown = round.variants.slice(0, STRIP_MAX);
  const v = open ? round.variants.find((x) => x.variantId === open) : undefined;
  return (
    <div className="fp-vstrip" data-compact={compact || undefined} data-testid={`fp-vstrip-${dimension}`}>
      <ul aria-label={`${name}: round ${round.n} variants`}>
        {shown.map((x) => (
          <li key={x.variantId}>
            <button type="button" className="fp-vtile focus-ring" onClick={() => setOpen(x.variantId)}
              aria-label={`Variant ${x.label}: ${plainInline(x.summary)}`} title={plainInline(x.summary)}>
              <TileFace v={x} />
              <span className="fp-vtile-label">{x.label}{x.recommended && <Star size={11} aria-label="recommended" />}</span>
              {!compact && <span className="fp-vtile-sum"><Inline text={x.summary} /></span>}
            </button>
          </li>
        ))}
      </ul>
      {round.variants.length > STRIP_MAX && <span className="fp-vstrip-more">+{round.variants.length - STRIP_MAX}</span>}
      {v && (
        <VariantDialog gameId={gameId} dimension={dimension} name={name} explorationId={media.explorationId} v={v}
          onClose={() => setOpen(null)} onPicked={() => { setOpen(null); onPicked(); }} />
      )}
    </div>
  );
}

export function DecisionMedia({ gameId, dimension, name, media, size = 'lg', onPicked }: {
  gameId: string; dimension: string; name: string; media: DimensionMedia | undefined; size?: 'lg' | 'sm'; onPicked: () => void;
}) {
  if (!media) return null;
  if (media.picked) {
    // In a row a text pick adds nothing the row's answer does not already say: only pictures and spikes ride there.
    if (size === 'sm' && !media.picked.thumb && media.picked.kind !== 'spike') return null;
    return <StudioThumb gameId={gameId} dimension={dimension} name={name} picked={media.picked} size={size} />;
  }
  if (media.state === 'exploring' && media.current) {
    return <VariantStrip gameId={gameId} dimension={dimension} name={name} media={media} compact={size === 'sm'} onPicked={onPicked} />;
  }
  return null;
}
