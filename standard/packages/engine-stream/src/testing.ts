/** Test doubles for the decode path: a codec that loads no Basis, and a chunk source over memory. */
import { levelBytes } from '@pof-std/engine-render3d';
import { chunkError, isChunkRequest, type ChunkSource } from './chunks.ts';
import type { TextureCodec } from './codec.ts';

/** A TextureCodec of zero bytes of the right lengths: `uncompressedBytes` from inflate, `levelBytes` from transcode. */
export function fakeCodec(): TextureCodec {
  return {
    inflate: (_level, _supercompression, uncompressedBytes) => new Uint8Array(uncompressedBytes),
    transcode: (_uastc, width, height, target) => new Uint8Array(levelBytes(target, width, height, 0)),
  };
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * A ChunkSource over blobs held in memory, keyed by sha256. A whole request is verified against its key, a ranged
 * request level by level. Answers a copy, never a view of the stored blob.
 */
export function memoryChunks(blobs: Map<string, Uint8Array>): ChunkSource {
  return {
    async get(sha256, range) {
      const blob = blobs.get(sha256);
      if (blob === undefined) throw chunkError('missing', `no blob ${sha256}`);
      if (range === undefined) {
        const got = await sha256Hex(blob);
        if (got !== sha256) throw chunkError('hash', `blob ${sha256} hashes to ${got}`);
        return blob.slice();
      }
      if (!isChunkRequest({ kind: 'pof.chunk-request', id: 0, sha256, range }) || range.offset + range.bytes > blob.length) {
        throw chunkError('range', `range ${range.offset}+${range.bytes} is not a valid range of the ${blob.length}-byte blob ${sha256}`);
      }
      const bytes = blob.slice(range.offset, range.offset + range.bytes);
      for (const l of range.levels) {
        const got = await sha256Hex(bytes.subarray(l.offset - range.offset, l.offset - range.offset + l.bytes));
        if (got !== l.sha256) throw chunkError('hash', `level at ${l.offset} of blob ${sha256} hashes to ${got}, expected ${l.sha256}`);
      }
      return bytes;
    },
  };
}
