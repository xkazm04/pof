/**
 * The texture codec: one stored KTX2 level at a time, zstd inflate then UASTC to a GPU target. Basis Universal and zstd
 * are three's builds; this file only evaluates and calls them, so it runs in a page, a worker or a Node test.
 */
import { ZSTDDecoder } from 'three/examples/jsm/libs/zstddec.module.js';
import { levelBytes, type TextureTarget } from '@pof-std/engine-render3d';
import { BASIS_FORMAT } from './targets.ts';

export interface TextureCodec {
  /** The level's UASTC bytes; throws when they are not `uncompressedBytes` long. */
  inflate(level: Uint8Array, supercompression: 'none' | 'zstd', uncompressedBytes: number): Uint8Array;
  /** One UASTC level of `width` x `height` texels to `target`; the answer is `levelBytes(target, width, height, 0)` long. */
  transcode(uastc: Uint8Array, width: number, height: number, target: TextureTarget): Uint8Array;
}

/** three's `basis_transcoder.js` as text and `basis_transcoder.wasm` as bytes. */
export interface CodecBinaries { basisScript: string; basisWasm: Uint8Array }

interface BasisModule {
  initializeBasis(): void;
  transcodeUASTCImage(
    format: number, out: Uint8Array, outBlocksOrPixels: number, uastc: Uint8Array, blocksX: number, blocksY: number, width: number, height: number,
    level: number, sliceOffset: number, sliceLength: number, decodeFlags: number, hasAlpha: boolean, isVideo: boolean,
    rowPitch: number, rowCount: number, channel0: number, channel1: number,
  ): boolean;
}
type BasisFactory = (o: { wasmBinary: Uint8Array }) => Promise<BasisModule>;

/**
 * Loads Basis from its two binaries and initialises zstd. The Basis script is a classic Emscripten script that defines
 * `var BASIS`; it is evaluated in a function scope that supplies the three CommonJS names its glue reads. In a page or
 * worker `nodeRequire` is left out and the glue takes its web branch; a Node caller passes `createRequire(...)`.
 */
export async function createTextureCodec(b: CodecBinaries, o?: { nodeRequire?: unknown }): Promise<TextureCodec> {
  const factory = new Function('require', '__filename', '__dirname', `${b.basisScript}\nreturn BASIS;`)(o?.nodeRequire, '', '') as BasisFactory;
  const zstd = new ZSTDDecoder();
  const [basis] = await Promise.all([factory({ wasmBinary: b.basisWasm }), zstd.init()]);
  basis.initializeBasis();
  return {
    inflate(level, supercompression, uncompressedBytes) {
      if (supercompression !== 'none' && supercompression !== 'zstd') throw new Error(`supercompression ${String(supercompression)} is not none or zstd`);
      const out = supercompression === 'zstd' ? zstd.decode(level, uncompressedBytes) : level;
      if (out.length !== uncompressedBytes) {
        throw new Error(`${supercompression === 'zstd' ? 'inflated' : 'stored'} level size: expected ${uncompressedBytes} bytes, got ${out.length}`);
      }
      return out;
    },
    transcode(uastc, width, height, target) {
      const blocksX = Math.ceil(width / 4);
      const blocksY = Math.ceil(height / 4);
      if (uastc.length !== blocksX * blocksY * 16) throw new Error(`UASTC level of ${width}x${height} must be ${blocksX * blocksY * 16} bytes, got ${uastc.length}`);
      const out = new Uint8Array(levelBytes(target, width, height, 0));
      const count = target === 'rgba8' ? width * height : blocksX * blocksY;
      const ok = basis.transcodeUASTCImage(BASIS_FORMAT[target], out, count, uastc, blocksX, blocksY, width, height, 0, 0, uastc.length, 0, false, false, 0, 0, -1, -1);
      if (!ok) throw new Error(`Basis could not transcode a ${width}x${height} UASTC level to ${target}`);
      return out;
    },
  };
}
