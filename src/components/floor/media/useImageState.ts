'use client';

/** Whether a picture drawn as a CSS background has arrived (`wait`, `ready`, `failed`): a background has no events. */
import { useEffect, useState } from 'react';

export type ImageState = 'wait' | 'ready' | 'failed';

export function useImageState(src: string | undefined): ImageState {
  const [seen, setSeen] = useState<{ src: string; state: ImageState } | null>(null);
  useEffect(() => {
    if (!src) return;
    const img = new Image();
    let live = true;
    img.onload = () => { if (live) setSeen({ src, state: 'ready' }); };
    img.onerror = () => { if (live) setSeen({ src, state: 'failed' }); };
    img.src = src;
    return () => { live = false; };
  }, [src]);
  return src && seen?.src === src ? seen.state : 'wait';
}
