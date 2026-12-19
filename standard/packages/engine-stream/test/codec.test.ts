import { beforeAll, describe, expect, it } from 'vitest';
import { loadTranscoder, type Transcoder } from '@pof-std/engine-cook';
import { levelBytes, type TextureTarget } from '@pof-std/engine-render3d';
import { levelSize, uastcLevelBytes } from '@pof-std/engine-world';
import { BASIS_FORMAT, TARGET_ORDER, commonTarget, createTextureCodec, type TextureCodec } from '../src/index.ts';
import { basisBinaries, nodeRequire, textureBlob, textures } from './helpers.ts';

interface Ktx2File {
  isValid(): boolean;
  startTranscoding(): boolean;
  getImageTranscodedSizeInBytes(level: number, layer: number, face: number, format: number): number;
  transcodeImage(dst: Uint8Array, level: number, layer: number, face: number, format: number, alpha: number, c0: number, c1: number): number;
  close(): void;
  delete(): void;
}

/** The container path, for the targets engine-cook's loader does not offer: a second Basis instance and its KTX2File. */
async function containerPath(): Promise<(ktx2: Uint8Array, level: number, target: TextureTarget) => Uint8Array> {
  const b = basisBinaries();
  const factory = new Function('require', '__filename', '__dirname', `${b.basisScript}\nreturn BASIS;`)(nodeRequire, '', '') as (
    o: { wasmBinary: Uint8Array },
  ) => Promise<{ initializeBasis(): void; KTX2File: new (d: Uint8Array) => Ktx2File }>;
  const basis = await factory({ wasmBinary: b.basisWasm });
  basis.initializeBasis();
  return (ktx2, level, target) => {
    const f = new basis.KTX2File(ktx2);
    try {
      if (!f.isValid() || !f.startTranscoding()) throw new Error('KTX2File refused the fixture');
      const out = new Uint8Array(f.getImageTranscodedSizeInBytes(level, 0, 0, BASIS_FORMAT[target]));
      if (!f.transcodeImage(out, level, 0, 0, BASIS_FORMAT[target], 0, -1, -1)) throw new Error(`transcodeImage failed at ${level} ${target}`);
      return out;
    } finally {
      f.close();
      f.delete();
    }
  };
}

let codec: TextureCodec;
let cook: Transcoder;
let container: Awaited<ReturnType<typeof containerPath>>;

beforeAll(async () => {
  [codec, cook, container] = await Promise.all([createTextureCodec(basisBinaries(), { nodeRequire }), loadTranscoder(), containerPath()]);
});

describe('targets', () => {
  it('picks the first target of TARGET_ORDER every list holds, rgba8 always held', () => {
    expect(TARGET_ORDER).toEqual(['bc7', 'astc4x4', 'etc2', 'rgba8']);
    expect(commonTarget([])).toBe('rgba8');
    expect(commonTarget([['bc7', 'etc2'], ['etc2', 'bc7']])).toBe('bc7');
    expect(commonTarget([['bc7'], ['astc4x4', 'etc2']])).toBe('rgba8');
    expect(commonTarget([['etc2', 'astc4x4'], ['astc4x4']])).toBe('astc4x4');
    expect(commonTarget([[], ['bc7']])).toBe('rgba8');
  });
});

describe('the texture codec', () => {
  it('a level transcoded alone equals the container path', () => {
    let compared = 0;
    for (const name of ['quad16', 'base']) {
      const { descriptor: d } = textures[name];
      const blob = textureBlob(name);
      d.levels.forEach((lv, k) => {
        const { width, height } = levelSize(d.width, d.height, k);
        const uastc = codec.inflate(blob.subarray(lv.offset, lv.offset + lv.bytes), 'zstd', uastcLevelBytes(d.width, d.height, k));
        for (const target of TARGET_ORDER) {
          const alone = codec.transcode(uastc, width, height, target);
          expect(alone.length).toBe(levelBytes(target, width, height, 0));
          expect(alone).toEqual(container(blob, k, target));
          if (target === 'bc7' || target === 'rgba8') {
            const r = cook.transcode(blob, k, target === 'bc7' ? 'bc7' : 'rgba32');
            if (!r.ok) throw new Error(r.detail);
            expect(alone).toEqual(r.data);
          }
          compared++;
        }
      });
    }
    expect(compared).toBe((5 + 4) * 4);
  });

  it('inflate refuses a level whose inflated size is wrong', () => {
    const { descriptor: d } = textures.quad16;
    const lv = d.levels[0];
    const stored = textureBlob('quad16').subarray(lv.offset, lv.offset + lv.bytes);
    expect(codec.inflate(stored, 'zstd', 256).length).toBe(256);
    expect(() => codec.inflate(stored, 'zstd', 272)).toThrow(/expected 272 .*got 256/);
    expect(() => codec.inflate(new Uint8Array(10), 'none', 16)).toThrow(/expected 16 .*got 10/);
    const raw = new Uint8Array(16);
    expect(codec.inflate(raw, 'none', 16)).toBe(raw);
  });

  it('inflate refuses an unknown supercompression and a zstd level of garbage', () => {
    expect(() => codec.inflate(new Uint8Array(16), 'lz' as never, 16)).toThrow(/supercompression lz/);
    expect(() => codec.inflate(new Uint8Array(25).fill(0x55), 'zstd', 256)).toThrow(/expected 256 bytes/);
  });

  it('transcode throws when Basis answers false', () => {
    // A block whose mode bits name no UASTC mode (found by a seeded search over random blocks; Basis refuses it on
    // every target). Fixed fills (all 0x00, 0xff, 0xaa) all transcode, so random bytes are not a reliable refusal.
    const reserved = Uint8Array.from([103, 90, 231, 213, 168, 48, 120, 245, 115, 210, 142, 200, 185, 129, 161, 196]);
    for (const target of TARGET_ORDER) expect(() => codec.transcode(reserved, 4, 4, target)).toThrow(new RegExp(`could not transcode a 4x4 UASTC level to ${target}`));
  });

  it('transcode refuses UASTC bytes of the wrong length', () => {
    expect(() => codec.transcode(new Uint8Array(15), 4, 4, 'bc7')).toThrow(/16/);
  });
});
