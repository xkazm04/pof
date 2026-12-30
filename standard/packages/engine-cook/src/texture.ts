import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { TextureResourceSchema, type TextureResource } from '@pof-std/contracts';
import { readKtx2Info, uastcLevelBytes } from '@pof-std/engine-world';
import sharp from 'sharp';
import type { CookCache } from './cache.ts';
import type { GateLog } from './gates.ts';
import { ktxArgs, type KtxTool } from './ktxTool.ts';
import { createLimiter, runProcess } from './processPool.ts';
import type { BlobStore } from './store.ts';

/**
 * What the texture codec version stands for: ktx create with UASTC quality 2, a tool-generated mip chain,
 * one thread, no RDO, zstd level 3 when asked, the transfer function from the role. Bump it when any changes.
 */
export const TEXTURE_CODEC_VERSION = 1;

/** Row 0 on top, 4 bytes per texel. */
export interface RawImage {
  width: number;
  height: number;
  rgba: Uint8Array;
}

export interface TextureJob {
  image: RawImage;
  role: TextureResource['role'];
  channels: 'rgb' | 'rgba';
  supercompression: 'none' | 'zstd';
  /** Texels of gutter at level 0 (recorded in the descriptor). */
  gutter: number;
}

export interface TextureCooker {
  cook(job: TextureJob): Promise<TextureResource>;
  /** Waits for running jobs; afterwards every `cook` rejects. */
  close(): Promise<void>;
}

export interface TextureCookerOptions {
  tool: KtxTool;
  store: BlobStore;
  cache: CookCache;
  /** At most this many tool processes at once. */
  jobs: number;
  /** Temporary PNG and KTX2 files go here; each is removed when its job ends. */
  tmpDir: string;
  log: GateLog;
  /** A tool run longer than this is killed and the texture refused (default 10 minutes). */
  timeoutMs?: number;
}

const MAX_SIDE = 8192;
const DEFAULT_TIMEOUT_MS = 600_000;
const sha256Of = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');
const okSide = (n: number): boolean => Number.isInteger(n) && n >= 4 && n <= MAX_SIDE && n % 4 === 0;
const lastLine = (s: string): string => s.trim().split('\n').pop()?.trim() ?? '';

/**
 * A texture's cache key: the pixels' sha256 and shape, the job, the tool's sha256, the full argument list
 * `args` builds for it (placeholder file names) and `TEXTURE_CODEC_VERSION`. `args` is a seam for tests.
 */
export function textureCacheKey(
  job: { pixels: string; width: number; height: number } & Omit<TextureJob, 'image'>,
  toolSha256: string,
  args: typeof ktxArgs = ktxArgs,
): unknown {
  const { pixels, width, height, role, channels, supercompression } = job;
  return {
    stage: 'texture', pixels, width, height, role, channels, supercompression, toolSha256, codecVersion: TEXTURE_CODEC_VERSION,
    args: args({ role, channels, supercompression, gutter: job.gutter }, 'input.png', 'output.ktx2'),
  };
}

export function createTextureCooker(o: TextureCookerOptions): TextureCooker {
  const pool = createLimiter(o.jobs);
  const timeoutMs = o.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const running = new Set<Promise<unknown>>();
  let closed = false;

  /** Logs one refusal and returns the error to reject with. */
  const refuse = (gate: string, subject: string, detail: string): Error => {
    o.log.add({ gate, state: 'refuse', subject, detail });
    return new Error(`texture ${subject}: ${detail}`);
  };

  /** Runs the tool on a temporary PNG; the temporaries are gone when this settles. */
  const encode = (job: TextureJob, subject: string): Promise<Uint8Array> =>
    pool.run(async () => {
      await mkdir(o.tmpDir, { recursive: true });
      const base = join(o.tmpDir, `tex-${process.pid}-${randomBytes(6).toString('hex')}`);
      const png = `${base}.png`;
      const out = `${base}.ktx2`;
      try {
        const { width, height, rgba } = job.image;
        const pixels = job.channels === 'rgb' ? rgba.filter((_, i) => (i & 3) !== 3) : rgba;
        await sharp(Buffer.from(pixels.buffer, pixels.byteOffset, pixels.byteLength), { raw: { width, height, channels: job.channels === 'rgb' ? 3 : 4 } })
          .png({ compressionLevel: 1 })
          .toFile(png);
        const run = await runProcess(o.tool.path, [...(o.tool.launchArgs ?? []), ...ktxArgs(job, png, out)], timeoutMs);
        if (run.timedOut) throw refuse('texture-encode', subject, `ktx timed out after ${timeoutMs} ms`);
        if (run.code !== 0) throw refuse('texture-encode', subject, `ktx exited with ${run.code ?? run.error}: ${lastLine(run.stderr)}`);
        const buf = await readFile(out);
        return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
      } finally {
        // A leftover temporary file must never fail a texture or mask the refusal being reported.
        await Promise.all([png, out].map((f) => rm(f, { force: true, maxRetries: 3 }).catch(() => {})));
      }
    });

  /** The descriptor of a tool output, or a refusal when it is not the container the job asked for. */
  const describe = (job: TextureJob, subject: string, blob: Uint8Array): Omit<TextureResource, 'sha256' | 'bytes'> => {
    const { width, height } = job.image;
    const info = readKtx2Info(blob);
    if (!info.ok) throw refuse('texture-encode', subject, `ktx wrote an unreadable file (${info.reason}): ${info.detail}`);
    const v = info.value;
    const levelCount = Math.floor(Math.log2(Math.max(width, height))) + 1;
    const wrong =
      v.vkFormat !== 0 ? `vkFormat ${v.vkFormat}, not 0`
      : v.width !== width || v.height !== height ? `size ${v.width}x${v.height}`
      : v.levelCount !== levelCount ? `${v.levelCount} levels, not ${levelCount}`
      : v.supercompression !== job.supercompression ? `supercompression ${v.supercompression}`
      : v.levels.findIndex((l, i) => l.uncompressedBytes !== uastcLevelBytes(width, height, i) || (job.supercompression === 'none' && l.bytes !== l.uncompressedBytes));
    if (typeof wrong === 'string' || wrong >= 0) {
      throw refuse('texture-encode', subject, `ktx wrote ${typeof wrong === 'string' ? wrong : `level ${wrong} of the wrong size`}`);
    }
    return {
      kind: 'texture',
      codec: 'ktx2-uastc',
      codecVersion: TEXTURE_CODEC_VERSION,
      width,
      height,
      supercompression: job.supercompression,
      channels: job.channels,
      transfer: job.role === 'baseColor' || job.role === 'emissive' ? 'srgb' : 'linear',
      role: job.role,
      gutter: job.gutter,
      levels: v.levels.map((l) => ({ offset: l.offset, bytes: l.bytes, sha256: sha256Of(blob.subarray(l.offset, l.offset + l.bytes)) })),
    };
  };

  const cookOne = async (job: TextureJob): Promise<TextureResource> => {
    const { width, height, rgba } = job.image;
    const subject = `${job.role} ${width}x${height}`;
    if (!okSide(width) || !okSide(height)) throw refuse('texture-size', subject, `size ${width}x${height}: each side must be a multiple of 4 within 4..${MAX_SIDE}`);
    if (rgba.length !== width * height * 4) throw refuse('texture-pixels', subject, `rgba holds ${rgba.length} bytes, ${width}x${height} needs ${width * height * 4}`);
    if (!Number.isInteger(job.gutter) || job.gutter < 0) throw refuse('texture-job', subject, `gutter ${job.gutter} is not a non-negative integer`);

    const key = textureCacheKey({ pixels: sha256Of(rgba), width, height, role: job.role, channels: job.channels, supercompression: job.supercompression, gutter: job.gutter }, o.tool.sha256);
    const hit = TextureResourceSchema.safeParse(await o.cache.get(key));
    if (hit.success) {
      const cachedBlob = await o.store.get(hit.data.sha256).catch(() => undefined);
      if (cachedBlob?.byteLength === hit.data.bytes) return { ...hit.data, gutter: job.gutter };
    }

    const blob = await encode(job, subject);
    const d = describe(job, subject, blob);
    // The blob lands before the cache entry that names it.
    const put = await o.store.put(blob);
    const descriptor: TextureResource = { ...d, sha256: put.sha256, bytes: put.bytes };
    await o.cache.set(key, descriptor);
    return descriptor;
  };

  return {
    cook(job) {
      if (closed) return Promise.reject(new Error('texture cooker is closed'));
      const p = cookOne(job);
      const tracked = p.catch(() => {});
      running.add(tracked);
      void tracked.finally(() => running.delete(tracked));
      return p;
    },
    async close() {
      closed = true;
      while (running.size > 0) await Promise.all([...running]);
    },
  };
}

/**
 * Builds one RGBA image from single channels of others: output channel i comes from `sources[i]` (channel
 * `from`, inverted on request), each resized to `width` x `height` on its own, so no source's alpha
 * weights another channel. Channels without a source are 0 (r, g, b) or 255 (a).
 */
export async function repack(sources: { image: RawImage; from: 0 | 1 | 2 | 3; invert?: boolean }[], width: number, height: number): Promise<RawImage> {
  if (sources.length < 1 || sources.length > 4) throw new Error(`repack takes 1 to 4 sources, got ${sources.length}`);
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) throw new Error(`repack size ${width}x${height} is not positive`);
  const out = new Uint8Array(width * height * 4);
  for (let i = 3; i < out.length; i += 4) out[i] = 255;
  for (const [c, s] of sources.entries()) {
    const { image } = s;
    if (image.rgba.length !== image.width * image.height * 4) throw new Error(`repack source ${c}: rgba length ${image.rgba.length} does not match ${image.width}x${image.height}`);
    const plane = new Uint8Array(image.width * image.height);
    for (let i = 0; i < plane.length; i++) plane[i] = image.rgba[i * 4 + s.from];
    const sized =
      image.width === width && image.height === height
        ? plane
        : new Uint8Array(await sharp(plane, { raw: { width: image.width, height: image.height, channels: 1 } }).resize(width, height, { fit: 'fill' }).extractChannel(0).raw().toBuffer());
    if (sized.length !== width * height) throw new Error(`repack source ${c}: resize gave ${sized.length} bytes for ${width}x${height}`);
    for (let i = 0; i < sized.length; i++) out[i * 4 + c] = s.invert ? 255 - sized[i] : sized[i];
  }
  return { width, height, rgba: out };
}
