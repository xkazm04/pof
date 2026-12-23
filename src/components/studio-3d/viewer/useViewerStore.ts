import { create } from 'zustand';
import type { AssetClass } from '@/lib/visual-gen/polycount-presets';
import type { AssetStats } from './assetStats';
import type { ViewerLoadState } from './loadStatus';

export type RenderMode = 'textured' | 'solid' | 'wireframe';
export type { ViewerLoadState };

interface ViewerState {
  /** Object URL of the currently loaded model (null = no model loaded) */
  modelUrl: string | null;
  /** Original filename of the loaded model */
  modelName: string | null;
  renderMode: RenderMode;
  showGrid: boolean;
  showAxes: boolean;
  autoRotate: boolean;
  /** Geometry/material/texture stats for the loaded model (null until computed). */
  stats: AssetStats | null;
  /**
   * The asset class the USER stated for the loaded mesh — the input the triangle and
   * size grades resolve through. Null until stated, and never inferred from a filename:
   * `warrior.glb` is not evidence, and a wrong guess grades a character against a prop
   * ceiling. Null grades `unmeasured`, never "within budget".
   */
  assetClass: AssetClass | null;
  /**
   * The longest extent (m) this mesh was SUPPOSED to be, when the user states one. Null
   * falls back to `world-scale`'s nominal for the class, which exists only where it is
   * honest (a character = the 1.8 m UE5 Mannequin; a prop can be a coin or a wagon).
   */
  targetExtentM: number | null;
  /** Which of idle / loading / loaded / error is true of {@link modelUrl} right now. */
  loadState: ViewerLoadState;
  /** Why the load failed, when it did. Null in every other state. */
  loadError: string | null;
  /** Counts up when the SAME url must be loaded again (a retry after a failed load). */
  loadAttempt: number;

  setModel: (url: string | null, name?: string | null) => void;
  setRenderMode: (mode: RenderMode) => void;
  toggleGrid: () => void;
  toggleAxes: () => void;
  toggleAutoRotate: () => void;
  /** A load finished. Ignored when `url` is no longer the model on screen. */
  reportLoaded: (url: string, stats: AssetStats) => void;
  /** A load failed. Ignored when `url` is no longer the model on screen. */
  reportLoadError: (url: string, message: string) => void;
  /** The model was unmounted — its numbers describe nothing now. */
  clearStats: () => void;
  setAssetClass: (assetClass: AssetClass | null) => void;
  setTargetExtentM: (targetExtentM: number | null) => void;
  reset: () => void;
}

/**
 * Revoke `url` if it is a browser-local blob URL this viewer itself created via
 * `URL.createObjectURL` (a locally-picked file). Never revoke a served URL — library
 * assets and `Studio3D`'s generated-asset picker point `setModel` at `/api/...` paths,
 * and revoking one of those would do nothing to the served file but is still the wrong
 * call to make on a URL this store did not mint.
 *
 * `setModel` used to overwrite `modelUrl` with no cleanup at all: loading several local
 * files in one session (the toolbar's "Load Model" button) leaked one Object URL — and
 * the File bytes it pins in memory — per load, for the life of the page.
 */
export function revokeIfBlobUrl(url: string | null | undefined): void {
  if (url && url.startsWith('blob:')) URL.revokeObjectURL(url);
}

const INITIAL_STATE = {
  modelUrl: null,
  modelName: null,
  renderMode: 'textured' as RenderMode,
  showGrid: true,
  showAxes: true,
  autoRotate: false,
  stats: null as AssetStats | null,
  assetClass: null as AssetClass | null,
  targetExtentM: null as number | null,
  loadState: 'idle' as ViewerLoadState,
  loadError: null as string | null,
  loadAttempt: 0,
};

export const useViewerStore = create<ViewerState>((set, get) => ({
  ...INITIAL_STATE,

  /**
   * Point the viewer at a model.
   *
   * Clears `stats` in the SAME set as the name change: the previous model's triangle
   * count describes the previous model, and a 42 MB mesh takes seconds to resolve, so
   * leaving it behind put A's numbers under B's name for the whole window. A URL implies
   * `loading` — "asked for and not here yet" is never `idle`.
   *
   * Revokes the OUTGOING `modelUrl` first (see {@link revokeIfBlobUrl}) — unless it is
   * also the incoming one, which would revoke the URL out from under the load already
   * using it.
   *
   * The stated class and size belong to the outgoing model too: kept, they graded a prop
   * against the character ceiling the user had stated for the model before it.
   *
   * Asking for the model already on screen (or on its way) changes nothing. The viewer loads
   * per url, so a second `loading` would never be answered. After a failure it loads again.
   */
  setModel: (url, name = null) => {
    const { modelUrl: prev, loadState, loadAttempt } = get();
    if (url && url === prev && loadState !== 'error') return;
    if (prev !== url) revokeIfBlobUrl(prev);
    set({
      modelUrl: url,
      modelName: name,
      stats: null,
      ...(prev !== url ? { assetClass: null, targetExtentM: null } : { loadAttempt: loadAttempt + 1 }),
      loadState: url ? 'loading' : 'idle',
      loadError: null,
    });
  },
  setRenderMode: (mode) => set({ renderMode: mode }),
  toggleGrid: () => set((s) => ({ showGrid: !s.showGrid })),
  toggleAxes: () => set((s) => ({ showAxes: !s.showAxes })),
  toggleAutoRotate: () => set((s) => ({ autoRotate: !s.autoRotate })),

  // Both reports are keyed on the URL they belong to: loads are not cancellable, so a
  // superseded 42 MB fetch WILL land late, and applying it would re-open the exact lie
  // setModel just closed.
  reportLoaded: (url, stats) =>
    set((s) => (s.modelUrl !== url ? s : { stats, loadState: 'loaded' as ViewerLoadState, loadError: null })),
  reportLoadError: (url, message) =>
    set((s) =>
      s.modelUrl !== url ? s : { stats: null, loadState: 'error' as ViewerLoadState, loadError: message },
    ),
  clearStats: () => set({ stats: null }),

  setAssetClass: (assetClass) => set({ assetClass }),
  setTargetExtentM: (targetExtentM) => set({ targetExtentM }),
  reset: () => {
    revokeIfBlobUrl(get().modelUrl);
    set(INITIAL_STATE);
  },
}));
