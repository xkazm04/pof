/**
 * The Basis Universal transcoder shipped with three (`basis_transcoder.js` + `.wasm`), loaded in Node.
 * Part of the verifier: it must stay independent of the encoders (no import of texture, ktxTool or fakeKtx).
 */
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { runInThisContext } from 'node:vm';

export type TranscodeTarget = 'rgba32' | 'bc7';
/** `ms`: wall time of startTranscoding plus transcodeImage (the container parse is not counted). */
export type TranscodeResult = { ok: true; width: number; height: number; data: Uint8Array; ms: number } | { ok: false; detail: string };

export interface Transcoder {
  /** Transcodes one level (0 is the largest) of layer 0, face 0. Never throws. */
  transcode(ktx2: Uint8Array, level: number, target: TranscodeTarget): TranscodeResult;
}

/** basisu `transcoder_texture_format` values (three's KTX2Loader.TranscoderFormat). */
const FORMAT: Record<TranscodeTarget, number> = { bc7: 6, rgba32: 13 };

interface Ktx2FileHandle {
  isValid(): boolean;
  getLevels(): number;
  startTranscoding(): boolean;
  getImageLevelInfo(level: number, layer: number, face: number): { origWidth: number; origHeight: number };
  getImageTranscodedSizeInBytes(level: number, layer: number, face: number, format: number): number;
  transcodeImage(dst: Uint8Array, level: number, layer: number, face: number, format: number, getAlphaForOpaque: number, channel0: number, channel1: number): number;
  close(): void;
  delete(): void;
}
interface BasisModule {
  initializeBasis(): void;
  KTX2File: new (data: Uint8Array) => Ktx2FileHandle;
}

let loading: Promise<BasisModule> | undefined;

async function loadModule(): Promise<BasisModule> {
  const require = createRequire(import.meta.url);
  const jsPath = require.resolve('three/examples/jsm/libs/basis/basis_transcoder.js');
  const wasmPath = require.resolve('three/examples/jsm/libs/basis/basis_transcoder.wasm');
  const [source, wasm] = await Promise.all([readFile(jsPath, 'utf8'), readFile(wasmPath)]);
  // The file is a classic script defining `var BASIS` (Emscripten); three's package is ESM, so it cannot be
  // imported as a module. Evaluate it in a function scope that supplies the CommonJS names its Node branch reads.
  const factory = runInThisContext(`(function (require, __filename, __dirname) {\n${source}\nreturn BASIS;\n})`, { filename: jsPath }) as (
    req: NodeJS.Require,
    file: string,
    dir: string,
  ) => (o: { wasmBinary: Uint8Array }) => Promise<BasisModule>;
  const basis = await factory(require, jsPath, dirname(jsPath))({ wasmBinary: new Uint8Array(wasm.buffer, wasm.byteOffset, wasm.byteLength) });
  basis.initializeBasis();
  return basis;
}

export async function loadTranscoder(): Promise<Transcoder> {
  loading ??= loadModule().catch((err: unknown) => {
    loading = undefined;
    throw err;
  });
  const basis = await loading;
  return {
    transcode(ktx2, level, target) {
      let file: Ktx2FileHandle;
      try {
        file = new basis.KTX2File(ktx2);
      } catch (e) {
        return { ok: false, detail: `the Basis transcoder refused the bytes: ${e instanceof Error ? e.message : String(e)}` };
      }
      try {
        if (!file.isValid()) return { ok: false, detail: 'not a valid KTX2 file for the Basis transcoder' };
        const levels = file.getLevels();
        if (!Number.isInteger(level) || level < 0 || level >= levels) return { ok: false, detail: `level ${level} is outside the ${levels} levels` };
        const start = performance.now();
        if (!file.startTranscoding()) return { ok: false, detail: 'startTranscoding failed' };
        const info = file.getImageLevelInfo(level, 0, 0);
        const data = new Uint8Array(file.getImageTranscodedSizeInBytes(level, 0, 0, FORMAT[target]));
        if (!file.transcodeImage(data, level, 0, 0, FORMAT[target], 0, -1, -1)) return { ok: false, detail: `transcodeImage failed at level ${level} to ${target}` };
        return { ok: true, width: info.origWidth, height: info.origHeight, data, ms: performance.now() - start };
      } finally {
        file.close();
        file.delete();
      }
    },
  };
}
