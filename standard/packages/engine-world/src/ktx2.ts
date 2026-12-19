import type { BlobResult } from './blob.ts';
import { checkedAdd, checkedMul } from './checked.ts';

export interface Ktx2Info {
  vkFormat: number;
  width: number;
  height: number;
  levelCount: number;
  supercompression: 'none' | 'zstd' | 'other';
  /** Ordered as the level index is: level 0 (largest) first. */
  levels: { offset: number; bytes: number; uncompressedBytes: number }[];
}

const IDENTIFIER = [0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a];
const HEADER_BYTES = 80;
const LEVEL_ENTRY_BYTES = 24;

/** Reads the KTX2 header and level index only; never touches level data. */
export function readKtx2Info(bytes: Uint8Array): BlobResult<Ktx2Info> {
  const fail = (reason: 'bad-magic' | 'truncated' | 'bad-length', detail: string): BlobResult<Ktx2Info> => ({ ok: false, reason, detail });
  if (bytes.length < IDENTIFIER.length) return fail('truncated', `${bytes.length} bytes is shorter than the 12-byte identifier`);
  for (let i = 0; i < IDENTIFIER.length; i++) {
    if (bytes[i] !== IDENTIFIER[i]) return fail('bad-magic', 'not a KTX2 identifier');
  }
  if (bytes.length < HEADER_BYTES) return fail('truncated', `${bytes.length} bytes is shorter than the ${HEADER_BYTES}-byte header`);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const vkFormat = dv.getUint32(12, true);
  const width = dv.getUint32(20, true);
  const height = dv.getUint32(24, true);
  const levelCount = dv.getUint32(40, true);
  const scheme = dv.getUint32(44, true);
  if (width === 0 || height === 0) return fail('bad-length', `image size ${width}x${height} has a zero side`);
  if (levelCount === 0) return fail('bad-length', 'levelCount is 0');
  const indexBytes = checkedMul(levelCount, LEVEL_ENTRY_BYTES);
  const indexEnd = indexBytes === undefined ? undefined : checkedAdd(HEADER_BYTES, indexBytes);
  if (indexEnd === undefined || bytes.length < indexEnd) {
    return fail('truncated', `level index of ${levelCount} levels does not fit in ${bytes.length} bytes`);
  }
  const levels: Ktx2Info['levels'] = [];
  for (let i = 0; i < levelCount; i++) {
    const at = HEADER_BYTES + i * LEVEL_ENTRY_BYTES;
    const offset = Number(dv.getBigUint64(at, true));
    const length = Number(dv.getBigUint64(at + 8, true));
    const uncompressed = Number(dv.getBigUint64(at + 16, true));
    // Number() of a value past 2^53 rounds to something that is not a safe integer, so one check refuses all three.
    const end = checkedAdd(offset, length);
    if (end === undefined || !Number.isSafeInteger(uncompressed)) {
      return fail('bad-length', `level ${i} offset, length or size is not a safe integer`);
    }
    if (end > bytes.length) return fail('bad-length', `level ${i} ends at ${end}, past the ${bytes.length}-byte buffer`);
    levels.push({ offset, bytes: length, uncompressedBytes: uncompressed });
  }
  const supercompression = scheme === 0 ? 'none' : scheme === 2 ? 'zstd' : 'other';
  return { ok: true, value: { vkFormat, width, height, levelCount, supercompression, levels } };
}

/** Bytes of one UAST/ASTC 4x4 level: ceil(w/4) * ceil(h/4) * 16 at that mip size. */
export function uastcLevelBytes(width: number, height: number, level: number): number {
  const w = Math.max(1, Math.floor(width / 2 ** level));
  const h = Math.max(1, Math.floor(height / 2 ** level));
  return Math.ceil(w / 4) * Math.ceil(h / 4) * 16;
}
