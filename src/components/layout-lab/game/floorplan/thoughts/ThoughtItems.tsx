'use client';

/**
 * A part's items as the hall shows them, one proposal each: text as Markdown through /decide's parser (`BodyBlocks`
 * over `optionLines` `bodyLines`), a picture through `ViewImage`, audio as a plain player line, the files changed as a
 * list. A `pick` item (one with an `explorationId`) shows its variants from the Decision Studio (`useStudioMedia`, the
 * dimension whose exploration it is) as the Studio's tiles, and an item with its own `variants` (the usual case) shows
 * those; each tile has **Pick this**, which posts the thought's
 * review `{ action: 'pick', partIndex, itemId, variantId }`, NOT the Studio's own submit (that would settle a
 * decision, not the thought). The picked variant is marked. Read-only parts draw the same without the pick buttons.
 */
import { Check, FileText, Image as ImageIcon, Play } from 'lucide-react';
import type { ThoughtItem } from '@pof-std/contracts';
import type { DimensionMedia, MediaItem } from '@/lib/decision-studio/media';
import { BodyBlocks } from '@/components/decide/OptionText';
import { Inline, plainInline } from '@/components/decide/inlineMarkdown';
import { ViewImage } from '../blocks/ViewImage';
import { STRIP_MAX } from '../hall/VariantStrip';
import type { MediaMap } from '../hall/useStudioMedia';
import '../floorplan-studio.css';

const KIND_ICON = { text: FileText, image: ImageIcon, spike: Play } as const;

/** A thought's own file (a picture or audio in its worktree until the merge). */
export function thoughtFileUrl(gameId: string, thoughtId: string, rel: string): string {
  return `/api/games/${encodeURIComponent(gameId)}/thoughts/${encodeURIComponent(thoughtId)}/file?path=${encodeURIComponent(rel)}`;
}

type FileUrl = (rel: string) => string;

/** A picture: a `{ path }` is the thought's file, an `{ asset }` the game's imported asset. */
function ItemImage({ refTo, alt, fileUrl, w, h }: { refTo: NonNullable<ThoughtItem['image']>; alt: string; fileUrl: FileUrl; w: number; h: number }) {
  if ('asset' in refTo) return <ViewImage refTo={refTo} alt={alt} width={w} height={h} />;
  // eslint-disable-next-line @next/next/no-img-element -- served by the thought file route, not optimisable
  return <img className="fp-titem-img" src={fileUrl(refTo.path)} alt={alt} width={w} height={h} loading="lazy" />;
}

/** The item's own variants (the usual home of a pick): a tile each with Pick this. */
function OwnVariants({ item, canPick, busy, onPick, fileUrl }: {
  item: ThoughtItem; canPick: boolean; busy: boolean; onPick: (itemId: string, variantId: string) => void; fileUrl: FileUrl;
}) {
  return (
    <div className="fp-vstrip fp-titem-picks" data-testid={`fp-thought-picks-${item.id}`}>
      <ul aria-label={`${item.label}: variants`}>
        {(item.variants ?? []).map((v) => {
          const picked = item.picked === v.id;
          return (
            <li key={v.id} className="fp-titem-pick" data-picked={picked || undefined}>
              <span className="fp-vtile" title={v.text ? plainInline(v.text) : v.label}>
                {v.image ? <ItemImage refTo={v.image} alt={`Variant ${v.label}`} fileUrl={fileUrl} w={160} h={100} />
                  : <span className="fp-vtile-icon" data-kind="text"><FileText size={18} aria-hidden /></span>}
                <span className="fp-vtile-label">{v.label}{picked && <Check size={12} aria-label="picked" />}</span>
                {v.text && <span className="fp-vtile-sum"><Inline text={v.text} /></span>}
              </span>
              {canPick && (
                <button type="button" className="fp-btn fp-btn-sm focus-ring" disabled={busy || picked}
                  aria-label={`Pick variant ${v.label} for ${item.label}`} onClick={() => onPick(item.id, v.id)}>
                  {picked ? 'Picked' : 'Pick this'}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The Studio media of an exploration, wherever its dimension is. */
export function mediaOfExploration(media: MediaMap, explorationId: string): DimensionMedia | undefined {
  return Object.values(media).find((m) => m.explorationId === explorationId);
}

function variantsOf(m: DimensionMedia | undefined): MediaItem[] {
  if (!m) return [];
  if (m.current) return m.current.variants;
  return m.picked ? [m.picked] : [];
}

function PickTiles({ item, media, canPick, busy, onPick }: {
  item: ThoughtItem; media: MediaMap; canPick: boolean; busy: boolean; onPick: (itemId: string, variantId: string) => void;
}) {
  const variants = variantsOf(mediaOfExploration(media, item.explorationId ?? ''));
  if (!variants.length) {
    return <p className="fp-titem-note">The variants are in the Decision Studio and cannot be read here yet.</p>;
  }
  return (
    <div className="fp-vstrip fp-titem-picks" data-testid={`fp-thought-picks-${item.id}`}>
      <ul aria-label={`${item.label}: variants`}>
        {variants.slice(0, STRIP_MAX).map((v) => {
          const Icon = KIND_ICON[v.kind];
          const picked = item.picked === v.variantId;
          return (
            <li key={v.variantId} className="fp-titem-pick" data-picked={picked || undefined}>
              <span className="fp-vtile" title={plainInline(v.summary)}>
                {v.thumb
                  // eslint-disable-next-line @next/next/no-img-element -- a Studio file served by the file route
                  ? <img className="fp-vtile-img" src={v.thumb} alt={`Variant ${v.label}: ${plainInline(v.summary)}`} loading="lazy" />
                  : <span className="fp-vtile-icon" data-kind={v.kind}><Icon size={18} aria-hidden /></span>}
                <span className="fp-vtile-label">{v.label}{picked && <Check size={12} aria-label="picked" />}</span>
                <span className="fp-vtile-sum"><Inline text={v.summary} /></span>
              </span>
              {canPick && (
                <button type="button" className="fp-btn fp-btn-sm focus-ring" disabled={busy || picked}
                  aria-label={`Pick variant ${v.label} for ${item.label}`} onClick={() => onPick(item.id, v.variantId)}>
                  {picked ? 'Picked' : 'Pick this'}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Item({ item, media, canPick, busy, onPick, fileUrl }: {
  item: ThoughtItem; media: MediaMap; canPick: boolean; busy: boolean; onPick: (itemId: string, variantId: string) => void; fileUrl: FileUrl;
}) {
  return (
    <li className="fp-titem" data-type={item.type} data-item={item.id}>
      <h5 className="fp-titem-label">{item.label}</h5>
      {item.text && (item.type === 'text'
        ? <BodyBlocks body={item.text} className="fp-titem-md" label={item.label} />
        : <p className="fp-titem-sum"><Inline text={item.text} /></p>)}
      {item.image && <ItemImage refTo={item.image} alt={item.text ? plainInline(item.text) : item.label} fileUrl={fileUrl} w={320} h={180} />}
      {item.audio && (
        <p className="fp-titem-audio">
          <audio controls preload="none" src={fileUrl(item.audio)} aria-label={`${item.label}: listen`} />
          <span className="fp-mono">{item.audio}</span>
        </p>
      )}
      {item.files && item.files.length > 0 && (
        <ul className="fp-titem-files" aria-label={`${item.label}: files changed`}>
          {item.files.map((f) => <li key={f} className="fp-mono">{f}</li>)}
        </ul>
      )}
      {item.variants ? <OwnVariants item={item} canPick={canPick} busy={busy} onPick={onPick} fileUrl={fileUrl} />
        : item.explorationId && <PickTiles item={item} media={media} canPick={canPick} busy={busy} onPick={onPick} />}
    </li>
  );
}

export function ThoughtItems({ items, media, canPick, busy, onPick, fileUrl }: {
  items: ThoughtItem[]; media: MediaMap; canPick: boolean; busy: boolean; onPick: (itemId: string, variantId: string) => void; fileUrl: FileUrl;
}) {
  if (!items.length) return <p className="fp-titem-note">Nothing handed in for this part yet.</p>;
  return (
    <ol className="fp-titems">
      {items.map((it) => <Item key={it.id} item={it} media={media} canPick={canPick} busy={busy} onPick={onPick} fileUrl={fileUrl} />)}
    </ol>
  );
}
