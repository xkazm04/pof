'use client';

/**
 * A text variant as an option card, the shape most decisions take (2-4 options per question), built to be scanned in
 * a long run of decisions. Fixed zones, so every card in a row lines up: the example image (16:9, same size across the
 * row) when the variant has one, the letter and the headline (its lead-in as a bold kicker), the body as marked
 * bullets, and the action row pinned to the bottom. On a board (five or more options) the card is compact: image, the
 * headline clamped to two lines and the actions (a text-only card keeps its first two bullets); Focus has the rest. "Recommended" is a flag on the card's top edge (never a pre-pick);
 * a "decide later" option is drawn lighter so the real choices lead. One click anywhere on the card picks it (clicks on
 * its controls, or a click that ends a text selection, do not); the Pick button toggles as on every tile.
 */
import { useState, type MouseEvent } from 'react';
import { VariantActions } from './VariantActions';
import { shortcutFor, TileTags, type VariantTileProps } from './tileParts';
import { isDeferOption } from './optionLines';
import { OptionBullets, OptionHeadline } from './OptionText';

const IMAGE_FILE = /\.(png|jpe?g|webp|gif|avif|svg)$/i;

/** The variant's example image: its first file with an image extension. */
export const firstImage = (files: readonly string[] | undefined): string | undefined => files?.find((f) => IMAGE_FILE.test(f));

const CONTROL = 'button, a, input, textarea, select, label, [role="dialog"]';

export function OptionCard(p: VariantTileProps) {
  const { variant: v } = p;
  const [noteOpen, setNoteOpen] = useState(false);
  const image = firstImage(v.files);
  const key = shortcutFor(p.index, p.board);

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
      data-recommended={v.recommended || undefined}
      data-defer={isDeferOption(v.summary) || undefined}
      data-has-image={image ? 'true' : undefined}
      data-pickable={!p.pickLocked || undefined}
      aria-label={`Option ${v.label}`}
      onClick={onCard}
    >
      {v.recommended && (
        <span className="dc-rec" data-testid="recommended-badge" title="The agent recommends this option; it is not picked for you">
          <span aria-hidden>★</span> Recommended
        </span>
      )}
      {image && (
        <button type="button" className="dc-option-image focus-ring" onClick={p.onFocus} aria-label={`Open option ${v.label} full size`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a sandboxed Studio file, not an optimisable asset */}
          <img src={p.url(image)} alt={`Example for option ${v.label}`} loading="lazy" />
        </button>
      )}
      <header className="dc-option-head">
        <span className="dc-callout" aria-hidden="true">{v.label}</span>
        <OptionHeadline summary={v.summary} className="dc-option-title" />
      </header>
      <TileTags {...p} hideRecommended />
      {v.body && !(p.board && image) && (
        <OptionBullets body={v.body} className="dc-option-body" label={`Option ${v.label}, details`} limit={p.board ? 2 : undefined} />
      )}
      <footer className="dc-tile-foot">
        <VariantActions
          label={v.label}
          picked={p.picked}
          pickLocked={p.pickLocked}
          verdict={p.verdict}
          hasNote={!!p.note.trim()}
          noteOpen={noteOpen}
          compact
          shortcut={key}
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
