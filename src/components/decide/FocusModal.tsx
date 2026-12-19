'use client';

/**
 * Focus: one variant full size in the shared `ui/Modal`. A spike at its natural size (scaled down only when the window
 * is shorter), every image of an image variant, the full text; beside it the summary, the details and the same verdict
 * controls as the tile, so a verdict can be given without closing. With `onStep`, Previous / Next (and the left and
 * right arrow keys) flip through the round's variants in place, so a board of eight images is judged at full size.
 */
import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import type { Variant, VariantVerdict } from '@/lib/decision-studio/types';
import { VariantActions } from './VariantActions';
import { SpikeFrame } from './VariantMedia';
import { firstImage } from './OptionCard';
import { sourceText } from './tileParts';
import { BodyBlocks, OptionBullets, OptionHeadline } from './OptionText';
import { Inline } from './inlineMarkdown';

export interface FocusModalProps {
  variant: Variant | null;
  url: (file: string) => string;
  verdict: VariantVerdict;
  note: string;
  picked: boolean;
  pickLocked: boolean;
  onPick: () => void;
  onVerdict: (v: 'keep' | 'drop') => void;
  onNote: (note: string) => void;
  onClose: () => void;
  /** Where the shown variant sits in its round (0-based), for "3 of 8". */
  position?: { index: number; total: number };
  /** Show the previous (-1) or next (+1) variant of the round; absent, Focus shows one variant only. */
  onStep?: (delta: -1 | 1) => void;
}

/** Arrow keys flip Focus, unless the owner is typing in the note (or a field of a spike page). */
const FIELD = 'input, textarea, select, [contenteditable="true"], iframe';

export function FocusModal(p: FocusModalProps) {
  const v = p.variant;
  const [reload, setReload] = useState(0);
  const { onStep, position } = p;
  const hasPrev = !!onStep && !!position && position.index > 0;
  const hasNext = !!onStep && !!position && position.index < position.total - 1;
  // Capture phase, so the page's own arrow keys (step between decisions) see the press as handled and stay put.
  useEffect(() => {
    if (!v || !onStep) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (e.target instanceof Element && e.target.closest(FIELD)) return;
      e.preventDefault();
      if (e.key === 'ArrowLeft' && hasPrev) onStep(-1);
      if (e.key === 'ArrowRight' && hasNext) onStep(1);
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [v, onStep, hasPrev, hasNext]);
  return (
    <Modal open={!!v} onClose={p.onClose} title={v ? `Variant ${v.label}` : ''} className="dc-focus max-w-[min(96vw,1280px)]">
      {v && (
        <div className="dc-focus-grid" data-kind={v.kind}>
          <div className="dc-focus-media">
            {v.kind === 'spike' && v.files?.[0] && <SpikeFrame src={p.url(v.files[0])} label={v.label} reloadKey={reload} />}
            {v.kind === 'image' && (v.files ?? []).map((f, i) => (
              // eslint-disable-next-line @next/next/no-img-element -- a sandboxed Studio file, not an optimisable asset
              <img key={f} src={p.url(f)} alt={`Variant ${v.label}, image ${i + 1}`} />
            ))}
            {v.kind === 'text' && firstImage(v.files) && (
              // eslint-disable-next-line @next/next/no-img-element -- a sandboxed Studio file, not an optimisable asset
              <img src={p.url(firstImage(v.files) as string)} alt={`Example for option ${v.label}`} />
            )}
            {v.kind === 'text' && (v.body ? <OptionBullets body={v.body} className="dc-text dc-focus-bullets" label={`Option ${v.label}, details`} /> : <div className="dc-text"><Inline text={v.summary} /></div>)}
          </div>
          <div className="dc-focus-info">
            {onStep && position && position.total > 1 && (
              <nav className="dc-focus-nav" aria-label="Variants of this round">
                <button type="button" className="dc-btn dc-btn-quiet dc-btn-icon focus-ring" data-action="prev" disabled={!hasPrev}
                  onClick={() => onStep(-1)} aria-label="Previous variant" title="Previous variant (left arrow)">
                  <ChevronLeft size={16} aria-hidden />
                </button>
                <span className="dc-focus-pos" aria-live="polite">{v.label}, {position.index + 1} of {position.total}</span>
                <button type="button" className="dc-btn dc-btn-quiet dc-btn-icon focus-ring" data-action="next" disabled={!hasNext}
                  onClick={() => onStep(1)} aria-label="Next variant" title="Next variant (right arrow)">
                  <ChevronRight size={16} aria-hidden />
                </button>
              </nav>
            )}
            <OptionHeadline summary={v.summary} className="dc-focus-summary" as="p" />
            {sourceText(v) && <p className="dc-source" data-testid="variant-source">{sourceText(v)}</p>}
            {v.kind !== 'text' && v.body && <BodyBlocks body={v.body} className="dc-focus-body" />}
            {v.kind === 'spike' && v.files?.[0] && (
              <p className="dc-focus-links">
                <button type="button" className="dc-link focus-ring" onClick={() => setReload((n) => n + 1)}>Restart the spike</button>
                <a className="dc-link focus-ring" href={p.url(v.files[0])} target="_blank" rel="noopener noreferrer">Open in a new tab</a>
              </p>
            )}
            <VariantActions label={v.label} picked={p.picked} pickLocked={p.pickLocked} verdict={p.verdict} hasNote={!!p.note.trim()}
              onPick={p.onPick} onVerdict={p.onVerdict} />
            <input type="text" className="dc-note-input focus-ring" aria-label={`Note on ${v.label}`} placeholder={`A note on ${v.label}`}
              value={p.note} maxLength={2000} onChange={(e) => p.onNote(e.target.value)} />
          </div>
        </div>
      )}
    </Modal>
  );
}
