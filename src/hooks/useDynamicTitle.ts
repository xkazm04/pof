'use client';

import { useEffect, useRef } from 'react';
import type { ActivitySummary } from '@/components/layout-lab/activityModel';
import { STATUS_ERROR, STATUS_SUCCESS, STATUS_WARNING } from '@/lib/chart-colors';
import {
  fromLabActivity,
  initialTabAttention,
  reduceTabAttention,
  type TabSignal,
  type TabTone,
} from '@/lib/shell/tabAttention';

const TONE_COLOR: Record<TabTone, string | null> = {
  none: null,
  running: STATUS_WARNING,
  attention: STATUS_WARNING,
  success: STATUS_SUCCESS,
  error: STATUS_ERROR,
};

// Cache original favicon href so we can restore it
let originalFaviconHref: string | null = null;
// The link this hook created when the page had none: restoring removes it again.
let createdFavicon: HTMLLinkElement | null = null;

function setFavicon(color: string | null) {
  const existing = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!color && !existing) return;
  const link: HTMLLinkElement =
    existing ??
    (() => {
      const el = document.createElement('link');
      el.rel = 'icon';
      document.head.appendChild(el);
      createdFavicon = el;
      return el;
    })();

  // Save original on first call
  if (originalFaviconHref === null) {
    originalFaviconHref = link.href || '';
  }

  if (!color) {
    if (link === createdFavicon) {
      link.remove();
      createdFavicon = null;
    } else {
      link.href = originalFaviconHref;
    }
    originalFaviconHref = null;
    return;
  }

  // A 32x32 canvas favicon: a coloured dot with a soft glow.
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(16, 16, 9, 0, Math.PI * 2);
  ctx.fill();

  ctx.shadowColor = color;
  ctx.shadowBlur = 6;
  ctx.beginPath();
  ctx.arc(16, 16, 5, 0, Math.PI * 2);
  ctx.fill();

  link.href = canvas.toDataURL('image/png');
}

const isVisible = () => document.visibilityState !== 'hidden';

/** Owns document.title + favicon for one mount: reduces signals, repaints only on tone change. */
function createTitleController(base: string) {
  let state = initialTabAttention(base);
  let painted: TabTone = 'none';
  let last: TabSignal = { running: 0, ended: [] };
  let timer: ReturnType<typeof setTimeout> | null = null;

  const apply = (signal: TabSignal) => {
    last = { ...signal, ended: [] };
    if (timer) { clearTimeout(timer); timer = null; }
    state = reduceTabAttention(state, signal, isVisible(), Date.now());
    if (document.title !== state.title) document.title = state.title;
    if (state.tone !== painted) {
      painted = state.tone;
      setFavicon(TONE_COLOR[painted]);
    }
    if (state.expiresAt !== null) {
      timer = setTimeout(() => apply(last), Math.max(0, state.expiresAt - Date.now()));
    }
  };
  const onVisibility = () => apply(last);
  document.addEventListener('visibilitychange', onVisibility);

  return {
    apply,
    dispose() {
      document.removeEventListener('visibilitychange', onVisibility);
      if (timer) clearTimeout(timer);
      if (document.title !== base) document.title = base;
      if (painted !== 'none') setFavicon(null);
    },
  };
}

/**
 * Tab title + favicon for running work (see `src/lib/shell/tabAttention.ts`): the ActivityChip's
 * summary over the document's own title at mount (left untouched while nothing runs or ends).
 */
export function useDynamicTitle(summary: ActivitySummary) {
  const controllerRef = useRef<ReturnType<typeof createTitleController> | null>(null);
  const prevRef = useRef<ActivitySummary | null>(null);

  useEffect(() => {
    const ctl = createTitleController(document.title);
    controllerRef.current = ctl;
    return () => {
      ctl.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = summary;
    controllerRef.current?.apply(fromLabActivity(prev, summary));
  }, [summary]);
}
