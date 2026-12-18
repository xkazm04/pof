'use client';

/**
 * Focus: one variant full size in the shared `ui/Modal`. A spike at its natural size (scaled down only when the window
 * is shorter), every image of an image variant, the full text; beside it the summary, the details and the same verdict
 * controls as the tile, so a verdict can be given without closing.
 */
import { useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import type { Variant, VariantVerdict } from '@/lib/decision-studio/types';
import { VariantActions } from './VariantActions';
import { SpikeFrame } from './VariantMedia';
import { firstImage } from './OptionCard';
import { sourceText } from './tileParts';
import { OptionBullets, OptionHeadline } from './OptionText';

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
}

export function FocusModal(p: FocusModalProps) {
  const v = p.variant;
  const [reload, setReload] = useState(0);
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
            {v.kind === 'text' && (v.body ? <OptionBullets body={v.body} className="dc-text dc-focus-bullets" label={`Option ${v.label}, details`} /> : <div className="dc-text">{v.summary}</div>)}
          </div>
          <div className="dc-focus-info">
            <OptionHeadline summary={v.summary} className="dc-focus-summary" as="p" />
            {sourceText(v) && <p className="dc-source" data-testid="variant-source">{sourceText(v)}</p>}
            {v.kind !== 'text' && v.body && <p className="dc-focus-body">{v.body}</p>}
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
