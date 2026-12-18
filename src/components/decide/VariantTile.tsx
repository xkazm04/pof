'use client';

/**
 * One variant as a gallery tile: its letter, its one-line summary, who made it (a quiet tag, absent while the round is
 * blind), the media as large as the tile allows, and the action row with an inline note. A spike tile wider than
 * `SIDE_MIN` puts the page on the left at the tile's full height and the text beside it; narrower tiles stack.
 */
import { useRef, useState } from 'react';
import type { Variant, VariantVerdict } from '@/lib/decision-studio/types';
import { useBoxSize } from './useBoxSize';
import { VariantActions } from './VariantActions';
import { SPIKE_H, SPIKE_W, VariantMedia } from './VariantMedia';

const SIDE_MIN = 520;
/** The action row's height under a side-by-side tile (it spans the tile; the page column gets the rest). */
const FOOT_H = 42;

export interface VariantTileProps {
  variant: Variant;
  url: (file: string) => string;
  verdict: VariantVerdict;
  note: string;
  picked: boolean;
  /** The exploration's written pick (state `picked`). */
  chosen: boolean;
  pickLocked: boolean;
  onPick: () => void;
  onVerdict: (v: 'keep' | 'drop') => void;
  onNote: (note: string) => void;
  onFocus: () => void;
}

export function sourceText(v: Variant): string | null {
  return v.source ? `${v.source.model.replace(/^claude-/, '')}${v.source.effort ? ` ${v.source.effort}` : ''}` : null;
}

export function VariantTile(p: VariantTileProps) {
  const { variant: v } = p;
  const ref = useRef<HTMLElement>(null);
  const size = useBoxSize(ref);
  const [noteOpen, setNoteOpen] = useState(false);
  const side = v.kind === 'spike' && !!size && size.w >= SIDE_MIN;
  const mediaW = side && size ? Math.round(Math.min((size.h - FOOT_H) * (SPIKE_W / SPIKE_H), size.w * 0.6)) : 0;
  const source = sourceText(v);
  return (
    <article
      ref={ref}
      className="dc-tile"
      data-variant={v.id}
      data-kind={v.kind}
      data-verdict={p.verdict}
      data-picked={p.picked || undefined}
      data-chosen={p.chosen || undefined}
      data-layout={side ? 'side' : 'stack'}
      style={side ? { gridTemplateColumns: `${mediaW}px minmax(0, 1fr)` } : undefined}
      aria-label={`Variant ${v.label}`}
    >
      <header className="dc-tile-head">
        <span className="dc-callout" aria-hidden="true">{v.label}</span>
        <p className="dc-tile-summary" title={v.summary}>{v.summary}</p>
        <span className="dc-tile-tags">
          {p.chosen && <span className="dc-tag" data-tone="ok"><span aria-hidden>◆</span> the answer</span>}
          {p.verdict === 'keep' && <span className="dc-tag" data-tone="ink"><span aria-hidden>✓</span> kept</span>}
          {p.verdict === 'drop' && <span className="dc-tag" data-tone="muted"><span aria-hidden>✕</span> dropped</span>}
          {source && <span className="dc-source" data-testid="variant-source" title={`Seat ${v.source?.seat}: ${v.source?.model}`}>{source}</span>}
        </span>
      </header>
      <div className="dc-tile-media">
        <VariantMedia variant={v} url={p.url} onOpen={p.onFocus} />
      </div>
      {side && v.body && <div className="dc-tile-body" tabIndex={0} aria-label={`Variant ${v.label}, details`}>{v.body}</div>}
      <footer className="dc-tile-foot">
        <VariantActions
          label={v.label}
          picked={p.picked}
          pickLocked={p.pickLocked}
          verdict={p.verdict}
          hasNote={!!p.note.trim()}
          noteOpen={noteOpen}
          onPick={p.onPick}
          onVerdict={p.onVerdict}
          onNoteToggle={() => setNoteOpen((o) => !o)}
          onFocus={p.onFocus}
        />
        {noteOpen && (
          <input
            type="text"
            className="dc-note-input focus-ring"
            aria-label={`Note on ${v.label}`}
            placeholder={`What should the next round keep or fix from ${v.label}?`}
            value={p.note}
            maxLength={2000}
            autoFocus
            onChange={(e) => p.onNote(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') setNoteOpen(false); }}
          />
        )}
      </footer>
    </article>
  );
}
