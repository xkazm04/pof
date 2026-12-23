/**
 * Qwen-Image cloud 2D runner — a text-to-image route next to the Leonardo
 * (`scripts/visual-gen/pof_leonardo.mjs`) front of the pipeline.
 *
 * REACH: this used to propose itself as "a route next to Leonardo" while having zero
 * production importers — a complete runner nothing in the app could reach. It is now
 * one of the two runner-backed entries in the 2D provider registry
 * (`src/lib/visual-gen/image-providers.ts`), driven by
 * POST /api/visual-gen/generate-2d from the Asset Forge's 2D Image tab. The gap-loop
 * batch scripts remain a separate, script-only caller path.
 *
 * Why add it: Qwen-Image 3.0's stated strength is the one thing the Leonardo
 * `gpt-image-2` front is weakest at — READABLE TEXT IN THE IMAGE (down to ~10px,
 * 12 languages, 20+ fonts) and multi-layer UI / infographic layouts in a single
 * pass. That maps onto the UI-facing catalog steps (icon sets, HUD mockups,
 * labelled sheets) rather than onto character concepts, where Leonardo stays the
 * keeper. It also reuses `QWEN_API_KEY` — the SAME DashScope account as the
 * Qwen-VL recognition seam (`src/lib/anim-critique/qwen.ts`), but a DIFFERENT
 * endpoint and a SEPARATE per-model quota, so generation spend never eats the
 * critique/gate budget.
 *
 * NOT a recognition model: the `qwen-image-*` family is generation + editing only
 * (no VQA). Recognition stays on `makeQwenVision`.
 *
 * Same testability shape as `tripo-runner.ts`: pure cores (body builder + response
 * parser) plus an injectable HTTP/fs seam, so the generate→download→write
 * orchestration is unit-tested without the network, credits, or disk.
 */
import { isQuotaError } from '@/lib/anim-critique/qwen';
import { notAnImageReason, sniffImageExt } from '@/lib/visual-gen/image-providers';
import { downloadPaidBytes } from '@/lib/visual-gen/paid-download';

export const QWEN_IMAGE_BASE = 'https://dashscope-intl.aliyuncs.com/api/v1';
export const QWEN_IMAGE_ENDPOINT = `${QWEN_IMAGE_BASE}/services/aigc/multimodal-generation/generation`;
/**
 * Strongest text-rendering / semantic-adherence tier of the Qwen-Image family.
 * Promoted 2.0-pro -> 3.0-pro on 2026-08-22 after verifying 3.0-pro live on this
 * account: 4/4 prompts returned a usable 1328x1328 PNG in ~10s each, including
 * clean isolated-subject-on-white concepts good enough to feed straight into the
 * image->3D front. Both 3.0 ids are listed for this key alongside the 2.0 tier.
 */
export const DEFAULT_QWEN_IMAGE_MODEL = 'qwen-image-3.0-pro';
/**
 * Each model carries its own quota — same separate-quota assumption as the VL chain.
 * Ordered newest-strongest first, then the previous default, so a quota wall
 * degrades one generation tier at a time rather than falling straight to the floor.
 * All four ids verified present on the account's model list (2026-08-22).
 */
export const DEFAULT_QWEN_IMAGE_FALLBACKS = [
  'qwen-image-3.0',
  'qwen-image-2.0-pro',
  'qwen-image-max',
  'qwen-image-plus',
];

export interface QwenImageSpec {
  prompt: string;
  /** Output path; its extension is corrected to the downloaded bytes' real format (sniffed). */
  outputPath: string;
  model?: string;
  /** Quota-exceeded chain; unset → DEFAULT_QWEN_IMAGE_FALLBACKS. */
  fallbackModels?: string[];
  negativePrompt?: string;
  /** e.g. '1328*1328'; unset → the model default. */
  size?: string;
  /** Let the model enrich a short prompt. Default true (DashScope default). */
  promptExtend?: boolean;
  watermark?: boolean;
  apiKey?: string;
}

export interface QwenImageResult {
  ok: boolean;
  error?: string;
  imagePath?: string;
  imageUrl?: string;
  /** Which model in the chain actually produced the image. */
  model?: string;
  durationMs: number;
}

export interface QwenImageDeps {
  fetch: typeof globalThis.fetch;
  writeFile: (path: string, data: Uint8Array) => Promise<void>;
  now: () => number;
  env?: Record<string, string | undefined>;
  /** Waits between download tries. */
  sleep?: (ms: number) => Promise<void>;
}

interface QwenImageBody {
  model: string;
  input: { messages: { role: 'user'; content: { text: string }[] }[] };
  parameters: Record<string, unknown>;
}

/** Build the DashScope multimodal-generation request body. Pure. */
export function buildQwenImageBody(spec: QwenImageSpec, model: string): QwenImageBody {
  const parameters: Record<string, unknown> = {};
  if (spec.size) parameters.size = spec.size;
  if (spec.negativePrompt) parameters.negative_prompt = spec.negativePrompt;
  if (spec.promptExtend !== undefined) parameters.prompt_extend = spec.promptExtend;
  if (spec.watermark !== undefined) parameters.watermark = spec.watermark;
  return {
    model,
    input: { messages: [{ role: 'user', content: [{ text: spec.prompt }] }] },
    parameters,
  };
}

/** Pull the generated image URL out of the response envelope. Pure. */
export function parseImageUrl(json: unknown): string | undefined {
  const choices = (json as { output?: { choices?: { message?: { content?: { image?: string }[] } }[] } })?.output
    ?.choices;
  for (const choice of choices ?? []) {
    for (const part of choice.message?.content ?? []) {
      if (typeof part.image === 'string' && part.image) return part.image;
    }
  }
  return undefined;
}

async function defaultWriteFile(path: string, data: Uint8Array): Promise<void> {
  const { writeFile, mkdir } = await import('node:fs/promises');
  const { dirname } = await import('node:path');
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, data);
}

/**
 * Generate one image and write it to `spec.outputPath`. Never throws and never
 * writes a partial file: a failure comes back as `{ ok: false, error }` with the
 * reason, so a Produce step can surface it (catalog Rule 4).
 */
export async function runQwenImage(spec: QwenImageSpec, deps?: Partial<QwenImageDeps>): Promise<QwenImageResult> {
  const d: QwenImageDeps = {
    fetch: deps?.fetch ?? globalThis.fetch,
    writeFile: deps?.writeFile ?? defaultWriteFile,
    now: deps?.now ?? Date.now,
    env: deps?.env ?? process.env,
  };
  const started = d.now();
  const done = (r: Omit<QwenImageResult, 'durationMs'>): QwenImageResult => ({ ...r, durationMs: d.now() - started });

  const apiKey = spec.apiKey || d.env?.QWEN_API_KEY || d.env?.DASHSCOPE_API_KEY;
  if (!apiKey) return done({ ok: false, error: 'QWEN_API_KEY (or DASHSCOPE_API_KEY) not set' });

  const primary = spec.model ?? DEFAULT_QWEN_IMAGE_MODEL;
  const fallbacks = spec.fallbackModels ?? DEFAULT_QWEN_IMAGE_FALLBACKS;
  const models = [primary, ...fallbacks.filter((m) => m !== primary)];

  let lastErr = '';
  // Where the attempt was when something THREW (a rejected fetch, a non-JSON body, a failed
  // write): reported with the reason, and the chain stops there — a transport or disk fault
  // is not a quota wall, so it must not buy the next paid model.
  let at: { model?: string; imageUrl?: string } = {};
  try {
    for (const model of models) {
      at = { model };
      const res = await d.fetch(QWEN_IMAGE_ENDPOINT, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(buildQwenImageBody(spec, model)),
      });

      if (!res.ok) {
        const body = await res.text().catch(() => '');
        lastErr = `Qwen-Image ${model} HTTP ${res.status}: ${body.slice(0, 200)}`;
        // A real error must not burn the rest of the chain; only quota falls through.
        if (!isQuotaError(res.status, body)) return done({ ok: false, error: lastErr });
        continue;
      }

      const url = parseImageUrl(await res.json());
      // An answered request with no image is not a quota wall: same rule as the non-quota
      // HTTP error above, so it must not buy the next paid model in the chain.
      if (!url) return done({ ok: false, error: `no image in the ${model} response`, model });

      at = { model, imageUrl: url };
      let bytes: Uint8Array;
      try {
        bytes = await downloadPaidBytes(url, {
          label: 'image download', fetchFn: d.fetch, refuse: notAnImageReason, ...(deps?.sleep ? { sleep: deps.sleep } : {}),
        });
      } catch (e) {
        return done({ ok: false, error: e instanceof Error ? e.message : String(e), imageUrl: url, model });
      }
      // Name the file after what was downloaded, never after what DashScope is assumed to send.
      const ext = sniffImageExt(bytes);
      const outPath = ext ? spec.outputPath.replace(/\.[A-Za-z0-9]+$/, '') + `.${ext}` : spec.outputPath;
      await d.writeFile(outPath, bytes);
      return done({ ok: true, imagePath: outPath, imageUrl: url, model });
    }
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    return done({ ok: false, error: `Qwen-Image ${at.model ?? ''} failed: ${reason}`, ...at });
  }

  return done({ ok: false, error: `all Qwen-Image models exhausted. last: ${lastErr}` });
}
