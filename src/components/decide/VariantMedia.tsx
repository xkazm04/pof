'use client';

/**
 * What a variant shows: a live spike page scaled to fit its box whole (the frame renders at its natural size and is
 * CSS-scaled, so nothing is cropped), an image fitted with `contain`, or the variant's text as a readable card.
 */
import { useRef } from 'react';
import type { Variant } from '@/lib/decision-studio/types';
import { useBoxSize } from './useBoxSize';
import { BodyBlocks } from './OptionText';

/** The size a spike page is drawn at before scaling (the council's spike pages are a 520 x 640 canvas under two bars). */
export const SPIKE_W = 560;
export const SPIKE_H = 720;

/** A live spike page: scripts only, never same-origin (it must not reach the app's cookies or routes as the page). */
export function SpikeFrame({ src, label, reloadKey = 0 }: { src: string; label: string; reloadKey?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const size = useBoxSize(box);
  const scale = size ? Math.max(0.1, Math.min(size.w / SPIKE_W, size.h / SPIKE_H)) : 0.5;
  return (
    <div ref={box} className="dc-spike" data-scale={scale.toFixed(2)}>
      <div className="dc-spike-fit" style={{ width: SPIKE_W * scale, height: SPIKE_H * scale }}>
        <iframe
          key={reloadKey}
          src={src}
          sandbox="allow-scripts"
          title={`Spike ${label}`}
          loading="lazy"
          width={SPIKE_W}
          height={SPIKE_H}
          style={{ transform: `scale(${scale})` }}
        />
      </div>
    </div>
  );
}

export function ImageMedia({ files, url, label, onOpen }: { files: string[]; url: (f: string) => string; label: string; onOpen?: () => void }) {
  if (!files.length) return <p className="dc-media-empty">No image in this variant.</p>;
  return (
    <button type="button" className="dc-image focus-ring" onClick={onOpen} aria-label={`Open variant ${label} full size`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a sandboxed Studio file, not an optimisable asset */}
      <img src={url(files[0])} alt={`Variant ${label}`} loading="lazy" />
      {files.length > 1 && <span className="dc-image-count">1 of {files.length} images</span>}
    </button>
  );
}

export function TextMedia({ variant }: { variant: Variant }) {
  return variant.body
    ? <BodyBlocks body={variant.body} className="dc-text" tabbable label={`Variant ${variant.label}, full text`} />
    : <p className="dc-media-empty">The summary is the whole answer.</p>;
}

/** The media a tile shows for a variant, by kind. */
export function VariantMedia({ variant: v, url, onOpen }: { variant: Variant; url: (f: string) => string; onOpen: () => void }) {
  if (v.kind === 'spike') {
    const entry = v.files?.[0];
    return entry ? <SpikeFrame src={url(entry)} label={v.label} /> : <p className="dc-media-empty">This spike has no page.</p>;
  }
  if (v.kind === 'image') return <ImageMedia files={v.files ?? []} url={url} label={v.label} onOpen={onOpen} />;
  return <TextMedia variant={v} />;
}
