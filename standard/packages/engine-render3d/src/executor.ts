import type { WorldChangeBatch } from './changes.ts';
import type { ApplyRefusal } from './world.ts';
import type { ResourceBatch } from './resources.ts';
import type { FrameRequest } from './frame.ts';

export type GraphicsApi = 'webgl2' | 'webgpu' | 'cpu';
export type ExecutorId = 'playcanvas' | 'poof' | 'wgpu' | 'cpu';

export interface ExecutorInit {
  canvas?: HTMLCanvasElement | OffscreenCanvas;
  api: GraphicsApi;
  width: number;
  height: number;
}

export interface ExecutorInfo {
  executor: ExecutorId;
  api: GraphicsApi;
  adapter: string;
  features: string[];
}

export type InitResult =
  | { ok: true; info: ExecutorInfo }
  | { ok: false; reason: 'api-unavailable' | 'init-failed'; detail: string };

export interface Capture {
  width: number;
  height: number;
  /** RGBA8, row 0 is the top row. */
  color: Uint8Array;
  /** 0 where nothing was drawn. */
  entityIds: Uint32Array;
  /** 0 near .. 1 far, 1 where nothing was drawn. */
  depth: Float32Array;
}

export interface ExecutorStats {
  /** Draw calls, triangles and instances are of the last colour pass. */
  drawCalls: number;
  triangles: number;
  instances: number;
  /** Instances not drawn because their mesh or material is not present yet. */
  skippedInstances: number;
  /** What this executor itself holds; a side it cannot know is omitted, never zeroed. */
  resourceBytes: { cpu?: number; gpu?: number };
  appliedRevision: number;
  appliedResourceSeq: number;
}

/**
 * One rule for every executor: applyWorld never refuses for a missing resource. render and capture skip an
 * instance whose mesh or material is not present and count it in skippedInstances. applyResources answers
 * 'unknown-id' only for a release of an id it does not hold.
 */
export interface Executor {
  init(o: ExecutorInit): Promise<InitResult>;
  applyResources(
    b: ResourceBatch,
  ): Promise<{ ok: true; seq: number } | { ok: false; reason: 'seq-gap' | 'unknown-id' | 'failed'; detail: string }>;
  applyWorld(b: WorldChangeBatch): { ok: true; revision: number } | { ok: false; refusal: ApplyRefusal };
  render(f: FrameRequest): { drawn: boolean };
  capture(f: FrameRequest): Promise<Capture>;
  stats(): ExecutorStats;
  destroy(): void;
}
