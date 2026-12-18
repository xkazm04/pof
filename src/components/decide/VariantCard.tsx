'use client';

/**
 * One variant in a round, as a column: its content (text / image / live spike), then the owner's controls: Pick
 * (one per exploration), Keep / Drop toggles and a note. Who made it shows only when the API sends `source`
 * (a blind round hides it until the exploration is picked).
 */
import { useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import type { Variant, VariantVerdict } from '@/lib/decision-studio/types';
import { decideUrls } from './api';

interface VariantCardProps {
  gameId: string;
  explorationId: string;
  roundId: string;
  variant: Variant;
  verdict: VariantVerdict;
  note: string;
  picked: boolean;
  /** The exploration's pick, when it is already written (`picked` state). */
  chosen: boolean;
  /** Picking is closed (the exploration is not `exploring`). */
  pickLocked: boolean;
  onPick: () => void;
  onVerdict: (v: 'keep' | 'drop') => void;
  onNote: (note: string) => void;
}

export function VariantCard(p: VariantCardProps) {
  const { variant: v } = p;
  const url = (f: string) => decideUrls.file(p.gameId, p.explorationId, p.roundId, f);
  const name = `pick-${p.explorationId}`;
  return (
    <article className="dc-variant" data-variant={v.id} data-verdict={p.verdict} aria-label={`Variant ${v.label}`}>
      <header className="dc-variant-head">
        <span className="dc-variant-label">{v.label}</span>
        {p.chosen && <span className="dc-mark" data-tone="ok"><span aria-hidden>◆</span> chosen</span>}
        {v.source
          ? <span className="dc-source" data-testid="variant-source">{v.source.seat ? `${v.source.seat} · ` : ''}{v.source.model}{v.source.effort ? ` ${v.source.effort}` : ''}</span>
          : null}
      </header>
      <p className="dc-summary">{v.summary}</p>
      {v.kind === 'text' && v.body && <div className="dc-body">{v.body}</div>}
      {v.kind === 'image' && <ImageFiles files={v.files ?? []} url={url} label={v.label} />}
      {v.kind === 'spike' && v.files?.[0] && <SpikeFrame src={url(v.files[0])} label={v.label} />}
      <div className="dc-controls">
        <label className="dc-pick">
          <input type="radio" name={name} checked={p.picked} disabled={p.pickLocked} onChange={p.onPick} onClick={() => { if (p.picked) p.onPick(); }} />
          Pick
        </label>
        <button type="button" className="dc-toggle focus-ring" aria-pressed={p.verdict === 'keep'} onClick={() => p.onVerdict('keep')}>Keep</button>
        <button type="button" className="dc-toggle focus-ring" aria-pressed={p.verdict === 'drop'} onClick={() => p.onVerdict('drop')}>Drop</button>
      </div>
      <label className="dc-note">
        <span>Note on {v.label}</span>
        <input type="text" value={p.note} maxLength={2000} onChange={(e) => p.onNote(e.target.value)} />
      </label>
    </article>
  );
}

function ImageFiles({ files, url, label }: { files: string[]; url: (f: string) => string; label: string }) {
  const [zoom, setZoom] = useState<string | null>(null);
  return (
    <div className="dc-images">
      {files.map((f, i) => (
        <button key={f} type="button" className="dc-thumb focus-ring" onClick={() => setZoom(f)} aria-label={`Zoom image ${i + 1} of variant ${label}`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a sandboxed Studio file, not an optimisable asset */}
          <img src={url(f)} alt={`Variant ${label}, image ${i + 1}`} loading="lazy" />
        </button>
      ))}
      <Modal open={zoom !== null} onClose={() => setZoom(null)} title={`Variant ${label}`} className="max-w-6xl">
        {/* eslint-disable-next-line @next/next/no-img-element -- see above */}
        {zoom && <img className="dc-zoom" src={url(zoom)} alt={`Variant ${label}, full size`} />}
      </Modal>
    </div>
  );
}

/** A live spike page: scripts only, never same-origin (it must not reach the app's cookies or routes as the page). */
function SpikeFrame({ src, label }: { src: string; label: string }) {
  const [nonce, setNonce] = useState(0);
  return (
    <div className="dc-spike">
      <iframe key={nonce} src={src} sandbox="allow-scripts" title={`Spike ${label}`} loading="lazy" />
      <div className="dc-spike-tools">
        <button type="button" className="dc-link focus-ring" onClick={() => setNonce((n) => n + 1)}>Reload</button>
        <a className="dc-link focus-ring" href={src} target="_blank" rel="noopener noreferrer">Open in new tab</a>
      </div>
    </div>
  );
}
