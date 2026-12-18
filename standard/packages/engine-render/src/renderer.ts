/**
 * The renderer seam. Game code talks to this interface only; PixiJS (engine-pixi) is adapter #1,
 * and a Poof-owned WebGPU/WebGL2 renderer replaces it later with no change to game code.
 * The engine owns no clock: the host calls `submit` once per frame it wants drawn.
 */
import type { FidelityTier } from '@pof-std/contracts';
import type { AssetId, Scene, SceneCommand } from './scene.ts';

/** What an asset load may yield; an adapter turns it into a GPU texture. */
export type ImageLike = ImageBitmap | HTMLImageElement | HTMLCanvasElement | OffscreenCanvas;

/** Host seam that resolves asset ids. `load` wins when present; otherwise the adapter fetches `url(id)`. */
export interface AssetSource {
  url(id: AssetId): string;
  load?(id: AssetId): Promise<ImageLike>;
}

export type RenderCanvas = HTMLCanvasElement | OffscreenCanvas;

export interface RendererInitOptions {
  width: number;
  height: number;
  assets: AssetSource;
  /** Device pixel ratio to render at; default 1. */
  resolution?: number;
  tier?: FidelityTier;
  reducedMotion?: boolean;
  /** Backend preference; adapters default to WebGL and treat WebGPU as an opt-in. */
  backend?: 'webgl' | 'webgpu';
  antialias?: boolean;
  /** Keep the drawing buffer readable after compositing (harnesses, screenshots). */
  preserveDrawingBuffer?: boolean;
}

export type LightingMode = 'normal' | 'flat-tint' | 'unlit';

export interface RenderStats {
  backend: 'webgl' | 'webgpu';
  tier: FidelityTier;
  lighting: LightingMode;
  /** Sprites in the scene / submitted after culling in the last drawn frame. */
  sprites: number;
  visibleSprites: number;
  /** Texture pages resident (loaded source images, not frame views). */
  textures: number;
  /** Point lights submitted in the last drawn frame. */
  lights: number;
  /** GPU draw calls in the last drawn frame, when the backend lets the adapter count them. */
  drawCalls?: number;
  /** Frames drawn and frames skipped because nothing changed. */
  framesDrawn: number;
  framesSkipped: number;
  /** Asset ids that failed to load, with the reason. */
  assetErrors: readonly { id: AssetId; reason: string }[];
}

export interface SubmitResult {
  drawn: boolean;
}

export interface Renderer {
  init(canvas: RenderCanvas, opts: RendererInitOptions): Promise<void>;
  /** Loads assets ahead of first use; resolves when all settled (failures land in stats().assetErrors). */
  preload(ids: readonly AssetId[]): Promise<void>;
  /**
   * Draws a frame from a whole scene, or from commands applied to the scene it holds. A frame
   * where nothing changed is skipped (a skipped draw never changes simulation: the scene is data).
   */
  submit(input: Scene | readonly SceneCommand[]): SubmitResult;
  resize(width: number, height: number, resolution?: number): void;
  /** A parameter change, never a remount: the next frame reads the new tier's budget. */
  setTier(tier: FidelityTier): void;
  setReducedMotion(reducedMotion: boolean): void;
  stats(): RenderStats;
  destroy(): void;
}
