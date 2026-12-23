// ─── Connection ─────────────────────────────────────────────────────────────

export interface BlenderConnection {
  host: string;
  port: number;
  /**
   * Whether the bridge answered the LAST liveness probe. This is not a cached
   * flag: `BlenderMCPService.probe()` round-trips a real `get_scene_info` before
   * this value is reported, so `true` means bytes came back, not "we once
   * dialled successfully". See `lastProbeAt` / `lastProbeError`.
   */
  connected: boolean;
  /** Epoch ms of the last probe that actually put bytes on the wire. */
  lastProbeAt?: number;
  /**
   * Why the last probe failed, in the addon's / socket's own words. Set whenever
   * a probe flips `connected` to false so the UI can say WHY the bridge went
   * away instead of only that it did. Cleared by a successful probe.
   */
  lastProbeError?: string;
}
// NOTE: there is deliberately no `blenderVersion` here. It was rendered by the
// connection bar and the setup wizard for months while NOTHING in the service
// ever wrote it — the only values in the tree were test fixtures. Neither the
// health check (`get_scene_info`) nor any other command on this bridge carries a
// Blender version, so the field could only ever have been a fabrication. The
// Script-History store no longer carries a Blender path or version at all (those members
// had no writer and were removed). The truthful source for the version is
// `GET /api/visual-gen/blender/detect`, which resolves Blender through the same
// `locateBlender` the headless runners spawn and reads `blender --version`.

export const DEFAULT_BLENDER_HOST = 'localhost';
export const DEFAULT_BLENDER_PORT = 9876;

// ─── TCP Protocol ───────────────────────────────────────────────────────────
// Wire format for Blender MCP addon (ahujasid/blender-mcp addon.py).
// Raw JSON over TCP, try-parse framing (no delimiter, no length prefix).

export interface BlenderCommand {
  type: string;
  params?: Record<string, unknown>;
}

export interface BlenderSuccessResponse {
  status: 'success';
  result: unknown;
}

export interface BlenderErrorResponse {
  status: 'error';
  message: string;
}

export type BlenderResponse = BlenderSuccessResponse | BlenderErrorResponse;

// ─── Scene ──────────────────────────────────────────────────────────────────

export interface ObjectSummary {
  name: string;
  type: string;
  location: [number, number, number];
  visible: boolean;
}

export interface ObjectInfo extends ObjectSummary {
  rotation: [number, number, number];
  scale: [number, number, number];
  modifiers: string[];
  materials: string[];
}

export interface SceneInfo {
  objects: ObjectSummary[];
  activeObject?: string;
  collections: string[];
  frameRange: [number, number];
}

// ─── Execution ──────────────────────────────────────────────────────────────

/** One parsed `POF_RESULT=` line a script printed (see `receipt.ts`). */
export interface Receipt {
  kind: string;
  [field: string]: unknown;
}

export interface ExecuteOutput {
  /** What the script printed — the addon's `output` or `result` text, never a stringified reply. */
  output: string;
  /** Every receipt in `output`, parsed once at the service edge. Read with `readReceipt`. */
  receipts: Receipt[];
}

// ─── Assets ─────────────────────────────────────────────────────────────────

/** The one list of asset sources; the type and the route guard derive from it. */
export const ASSET_SOURCES = ['polyhaven', 'sketchfab'] as const;
export type AssetSource = (typeof ASSET_SOURCES)[number];

export interface AssetResult {
  id: string;
  name: string;
  source: AssetSource;
  category: string;
  thumbnailUrl?: string;
}

export interface ImportedObject {
  objectName: string;
}

// ─── Generation ─────────────────────────────────────────────────────────────

/** The one list of providers the bridge can dispatch to; the type and the route guard derive from it. */
export const GENERATION_PROVIDERS = ['hyper3d', 'hunyuan3d'] as const;
export type GenerationProvider = (typeof GENERATION_PROVIDERS)[number];

export type JobStatus = 'pending' | 'processing' | 'completed' | 'failed';

export interface JobResult {
  jobId: string;
  status: 'pending' | 'processing';
}

export interface JobStatusResult {
  jobId: string;
  status: JobStatus;
  progress: number;
  resultUrl?: string;
}
