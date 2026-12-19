'use client';

/**
 * Review's picture side: the draft's Studio round as a gallery, the way /decide lays a round out (one row of up to four
 * equal tiles, five or six as two rows of three; every tile the same size). /decide's own tiles need the full variant
 * and its verdict / note state, which the hall's media read does not carry, so these are thin hall tiles on the same
 * reading order: the media zone (the image, a spike's still or a Live plate, or a kind plate so the row lines up), the
 * letter and the headline (`OptionHeadline`: its lead-in as a bold kicker), and two actions. **Pick this** posts the
 * body /decide sends for a pick with no note (`postSubmit`, page token), every Pick disabled while one is in flight;
 * **Focus** opens the variant large in the third layer (`FpModal`), the spike live there. A picked exploration shows
 * the winner large with "Picked B · round n" and Open in Decide.
 */
import { useRef, useState } from 'react';
import { ExternalLink, FileText, Image as ImageIcon, Maximize2, Play } from 'lucide-react';
import type { DimensionMedia, MediaItem } from '@/lib/decision-studio/media';
import { decideUrls, postSubmit } from '@/components/decide/api';
import { plainInline } from '@/components/decide/inlineMarkdown';
import { BodyBlocks, OptionHeadline } from '@/components/decide/OptionText';
import { SpikeFrame } from '@/components/decide/VariantMedia';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import { FpModal } from '../production/FpModal';
import { pickedLabel, type Picked } from './StudioThumb';

const KIND_ICON = { text: FileText, image: ImageIcon, spike: Play } as const;
const KIND_WORD = { text: 'Text', image: 'Image', spike: 'Live' } as const;

/** One pick at a time: the same post /decide makes, refused while another is in flight. */
function usePick(gameId: string, explorationId: string, onPicked: () => void) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ variantId: string; message: string } | null>(null);
  const inFlight = useRef(false);
  const pick = async (variantId: string) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(variantId);
    setError(null);
    const r = await postSubmit(gameId, { explorationId, verdicts: [], pickVariantId: variantId });
    inFlight.current = false;
    setBusy(null);
    if (!r.ok) { setError({ variantId, message: r.error }); return false; }
    onPicked();
    return true;
  };
  return { busy, error, pick, dismiss: () => setError(null) };
}

function Face({ v, withPlate }: { v: MediaItem; withPlate: boolean }) {
  if (v.thumb) {
    // eslint-disable-next-line @next/next/no-img-element -- a Studio file served by the file route
    return <img src={v.thumb} alt={`Variant ${v.label}: ${plainInline(v.summary)}`} loading="lazy" />;
  }
  if (!withPlate) return null;
  const Icon = KIND_ICON[v.kind];
  return <span className="fp-rv-plate" data-kind={v.kind}><Icon size={20} aria-hidden />{KIND_WORD[v.kind]}</span>;
}

function Big({ v, name }: { v: MediaItem; name: string }) {
  if (v.kind === 'spike' && v.entry) return <div className="fp-rv-bigspike"><SpikeFrame src={v.entry} label={v.label} /></div>;
  // eslint-disable-next-line @next/next/no-img-element -- a Studio file served by the file route
  if (v.thumb) return <img className="fp-rv-bigimg" src={v.thumb} alt={`${name}, variant ${v.label}: ${plainInline(v.summary)}`} />;
  return null;
}

function Picked({ gameId, dimension, name, p }: { gameId: string; dimension: string; name: string; p: Picked }) {
  return (
    <figure className="fp-rv-picked" data-testid="fp-rv-picked" data-kind={p.kind}>
      <div className="fp-rv-picked-media"><Big v={p} name={name} /></div>
      <figcaption>
        <span className="fp-rv-chip">{pickedLabel(p)}</span>
        <OptionHeadline summary={p.summary} className="fp-rv-tile-title" as="p" />
        <a className="fp-sthumb-link focus-ring" href={decideUrls.decide(gameId, dimension)}>Open in Decide<ExternalLink size={13} aria-hidden /></a>
      </figcaption>
    </figure>
  );
}

export function ReviewGallery({ gameId, dimension, name, media, onPicked }: {
  gameId: string; dimension: string; name: string; media: DimensionMedia; onPicked: () => void;
}) {
  const [focus, setFocus] = useState<string | null>(null);
  const picker = usePick(gameId, media.explorationId, onPicked);
  if (media.picked) return <Picked gameId={gameId} dimension={dimension} name={name} p={media.picked} />;
  const round = media.current;
  if (!round || round.variants.length === 0) return null;
  const vs = round.variants;
  const pictures = vs.some((v) => v.thumb || v.kind !== 'text');
  const open = focus ? vs.find((v) => v.variantId === focus) : undefined;
  const pickButton = (v: MediaItem, primary: boolean) => (
    <button type="button" className={`fp-btn fp-btn-sm focus-ring${primary ? ' fp-btn-primary' : ''}`} disabled={picker.busy !== null}
      aria-label={`Pick variant ${v.label}`} onClick={() => { void picker.pick(v.variantId).then((ok) => { if (ok) setFocus(null); }); }}>
      {picker.busy === v.variantId ? 'Sending…' : 'Pick this'}
    </button>
  );
  return (
    <section className="fp-rv-gallery" aria-label={`${name}: round ${round.n} variants`} data-testid="fp-rv-gallery">
      <header className="fp-rv-gallery-head">
        <b>Round {round.n}</b><span>{vs.length} variants · pick one, or confirm the draft</span>
        <a className="fp-sthumb-link focus-ring" href={decideUrls.decide(gameId, dimension)}>Open in Decide<ExternalLink size={13} aria-hidden /></a>
      </header>
      <ul className="fp-rv-tiles" data-count={Math.min(vs.length, 6)} data-pictures={pictures || undefined}>
        {vs.map((v) => (
          <li key={v.variantId} className="fp-rv-tile" data-kind={v.kind} data-recommended={v.recommended || undefined} data-testid={`fp-rv-tile-${v.label}`}>
            {v.recommended && <span className="fp-rv-rec" title="The agent recommends this variant; it is not picked for you"><span aria-hidden>★</span> Recommended</span>}
            {pictures && (
              <button type="button" className="fp-rv-media focus-ring" onClick={() => setFocus(v.variantId)} aria-label={`View variant ${v.label} large`}>
                <Face v={v} withPlate />
              </button>
            )}
            <div className="fp-rv-tile-head">
              <span className="fp-rv-callout" aria-hidden="true">{v.label}</span>
              <OptionHeadline summary={v.summary} className="fp-rv-tile-title" as="p" />
            </div>
            <div className="fp-rv-tile-foot">
              {pickButton(v, false)}
              <button type="button" className="fp-btn fp-btn-sm fp-btn-quiet focus-ring" onClick={() => setFocus(v.variantId)} aria-label={`Focus variant ${v.label}`}>
                <Maximize2 size={13} aria-hidden /><span className="fp-rv-btn-text">Focus</span>
              </button>
            </div>
            {picker.error?.variantId === v.variantId && !open && (
              <InlineErrorRetry message={picker.error.message} onRetry={() => { void picker.pick(v.variantId); }} onDismiss={picker.dismiss} />
            )}
          </li>
        ))}
      </ul>
      {open && (
        <FpModal open onClose={() => setFocus(null)} title={`${name}: variant ${open.label}`} wide>
          <div className="fp-vdialog" data-testid="fp-rv-focus" data-kind={open.kind}>
            {open.kind === 'spike' && open.entry ? <div className="fp-vdialog-spike"><SpikeFrame src={open.entry} label={open.label} /></div> : <Big v={open} name={name} />}
            <BodyBlocks body={open.summary} className="fp-vdialog-text" label={`Variant ${open.label}, summary`} />
            <div className="fp-vdialog-actions">
              {pickButton(open, true)}
              <a className="fp-btn focus-ring" href={decideUrls.decide(gameId, dimension)}>Open in Decide<ExternalLink size={14} aria-hidden /></a>
            </div>
            {picker.error?.variantId === open.variantId && (
              <InlineErrorRetry message={picker.error.message} onRetry={() => { void picker.pick(open.variantId); }} onDismiss={picker.dismiss} />
            )}
          </div>
        </FpModal>
      )}
    </section>
  );
}
