'use client';

/**
 * A text variant as a readable option card, the shape most decisions take (2-4 options per question): the example
 * image on top when the variant has one (its first image file, fitted with `contain`), the summary as the title, the
 * body as a few readable lines, and the action row. One click anywhere on the card picks it (clicks on its controls,
 * or a click that ends a text selection, do not); the Pick button toggles as on every tile.
 */
import { useState, type MouseEvent } from 'react';
import { VariantActions } from './VariantActions';
import { TileTags, type VariantTileProps } from './tileParts';

const IMAGE_FILE = /\.(png|jpe?g|webp|gif|avif|svg)$/i;

/** The variant's example image: its first file with an image extension. */
export const firstImage = (files: readonly string[] | undefined): string | undefined => files?.find((f) => IMAGE_FILE.test(f));

const CONTROL = 'button, a, input, textarea, select, label, [role="dialog"]';

export function OptionCard(p: VariantTileProps) {
  const { variant: v } = p;
  const [noteOpen, setNoteOpen] = useState(false);
  const image = firstImage(v.files);

  const onCard = (e: MouseEvent<HTMLElement>) => {
    if (p.pickLocked || p.picked) return;
    if (e.target instanceof Element && e.target.closest(CONTROL)) return;
    if (window.getSelection?.()?.toString()) return;
    (p.onChoose ?? p.onPick)();
  };

  return (
    <article
      className="dc-tile dc-option"
      data-variant={v.id}
      data-kind="text"
      data-verdict={p.verdict}
      data-picked={p.picked || undefined}
      data-chosen={p.chosen || undefined}
      data-has-image={image ? 'true' : undefined}
      data-pickable={!p.pickLocked || undefined}
      aria-label={`Option ${v.label}`}
      onClick={onCard}
    >
      {image && (
        <button type="button" className="dc-option-image focus-ring" onClick={p.onFocus} aria-label={`Open option ${v.label} full size`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a sandboxed Studio file, not an optimisable asset */}
          <img src={p.url(image)} alt={`Example for option ${v.label}`} loading="lazy" />
        </button>
      )}
      <header className="dc-tile-head">
        <span className="dc-callout" aria-hidden="true">{v.label}</span>
        <h3 className="dc-option-title">{v.summary}</h3>
      </header>
      <TileTags {...p} />
      {v.body && <div className="dc-option-body" tabIndex={0} aria-label={`Option ${v.label}, details`}>{v.body}</div>}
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
