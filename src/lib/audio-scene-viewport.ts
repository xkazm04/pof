/**
 * Pan and zoom math for the story map, pure and DOM-free. The view keeps one {@link Viewport} and applies it as a
 * `translate ... scale` transform: screen = pan + zoom * content, content = (screen - pan) / zoom.
 */

export interface Viewport {
  zoom: number;
  panX: number;
  panY: number;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Zoom limits — small floor so a 20+-zone level still fits, modest ceiling for detail work. */
export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 4;
/** Multiplicative step for the +/- buttons and keyboard shortcuts. */
export const ZOOM_STEP = 1.2;

export const IDENTITY_VIEW: Viewport = { zoom: 1, panX: 0, panY: 0 };

/** Clamp a zoom factor into the supported range. */
export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

/** Width of a bounds rect (≥1 to avoid divide-by-zero on degenerate scenes). */
export function boundsWidth(b: Bounds): number {
  return Math.max(1, b.maxX - b.minX);
}

/** Height of a bounds rect (≥1 to avoid divide-by-zero on degenerate scenes). */
export function boundsHeight(b: Bounds): number {
  return Math.max(1, b.maxY - b.minY);
}

/** Convert a screen point to content coordinates under the given viewport. */
export function screenToContent(view: Viewport, screenX: number, screenY: number): { x: number; y: number } {
  return {
    x: (screenX - view.panX) / view.zoom,
    y: (screenY - view.panY) / view.zoom,
  };
}

/** Pan that centres content point (`contentX`, `contentY`) in a `viewW`×`viewH` viewport. */
export function panToCenter(
  zoom: number,
  viewW: number,
  viewH: number,
  contentX: number,
  contentY: number,
): { panX: number; panY: number } {
  return {
    panX: viewW / 2 - contentX * zoom,
    panY: viewH / 2 - contentY * zoom,
  };
}

/**
 * Viewport+zoom that fits `bounds` inside a `viewW`×`viewH` canvas with `padding`
 * pixels of breathing room, centred. Returns identity when there is nothing to fit.
 */
export function fitView(bounds: Bounds | null, viewW: number, viewH: number, padding = 48): Viewport {
  if (!bounds || viewW <= 0 || viewH <= 0) return IDENTITY_VIEW;
  const w = boundsWidth(bounds);
  const h = boundsHeight(bounds);
  const zoom = clampZoom(Math.min((viewW - 2 * padding) / w, (viewH - 2 * padding) / h));
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  const { panX, panY } = panToCenter(zoom, viewW, viewH, cx, cy);
  return { zoom, panX, panY };
}
