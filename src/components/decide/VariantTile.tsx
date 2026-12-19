'use client';

/**
 * One variant as a gallery tile. A text variant is an option card (`./OptionCard`). An image or spike tile: its letter,
 * its one-line summary, the tags (recommended, verdict, who made it - absent while the round is blind), the media as
 * large as the tile allows, and the action row with an inline note. A spike tile wider than
 * `SIDE_MIN` puts the page on the left at the tile's full height and the text beside it; narrower tiles stack.
 */
import { useRef, useState } from 'react';
import { OptionCard } from './OptionCard';
import { shortcutFor, TileTags, type VariantTileProps } from './tileParts';
import { useBoxSize } from './useBoxSize';
import { VariantActions } from './VariantActions';
import { SPIKE_H, SPIKE_W, VariantMedia } from './VariantMedia';
import { BodyBlocks } from './OptionText';
import { Inline, plainInline } from './inlineMarkdown';

export { sourceText, type VariantTileProps } from './tileParts';

const SIDE_MIN = 520;
/** The action row's height under a side-by-side tile (it spans the tile; the page column gets the rest). */
const FOOT_H = 42;

/** A text variant is an option card; an image or a spike is a media tile. */
export function VariantTile(p: VariantTileProps) {
  return p.variant.kind === 'text' ? <OptionCard {...p} /> : <MediaTile {...p} />;
}

function MediaTile(p: VariantTileProps) {
  const { variant: v } = p;
  const ref = useRef<HTMLElement>(null);
  const size = useBoxSize(ref);
  const [noteOpen, setNoteOpen] = useState(false);
  const side = v.kind === 'spike' && !p.board && !!size && size.w >= SIDE_MIN;
  const mediaW = side && size ? Math.round(Math.min((size.h - FOOT_H) * (SPIKE_W / SPIKE_H), size.w * 0.6)) : 0;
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
        <p className="dc-tile-summary" title={plainInline(v.summary)}><Inline text={v.summary} /></p>
        <TileTags {...p} />
      </header>
      <div className="dc-tile-media">
        <VariantMedia variant={v} url={p.url} onOpen={p.onFocus} />
      </div>
      {side && v.body && <BodyBlocks body={v.body} className="dc-tile-body" tabbable label={`Variant ${v.label}, details`} />}
      <footer className="dc-tile-foot">
        <VariantActions
          label={v.label}
          picked={p.picked}
          pickLocked={p.pickLocked}
          verdict={p.verdict}
          hasNote={!!p.note.trim()}
          noteOpen={noteOpen}
          shortcut={p.board ? shortcutFor(p.index, true) : undefined}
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
