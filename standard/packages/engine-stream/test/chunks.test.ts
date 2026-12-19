import { describe, expect, it } from 'vitest';
import { suffixRange } from '@pof-std/engine-world';
import { isChunkReply, isChunkRequest, memoryChunks, type ChunkRequest } from '../src/index.ts';
import { textureBlob, textures } from './helpers.ts';

const SHA = 'a'.repeat(64);
const range: NonNullable<ChunkRequest['range']> = { offset: 10, bytes: 20, levels: [{ offset: 10, bytes: 8, sha256: SHA }, { offset: 18, bytes: 12, sha256: SHA }] };

describe('the chunk messages', () => {
  it('guards the two message shapes', () => {
    expect(isChunkRequest({ kind: 'pof.chunk-request', id: 1, sha256: SHA })).toBe(true);
    expect(isChunkRequest({ kind: 'pof.chunk-request', id: 0, sha256: SHA, range })).toBe(true);
    expect(isChunkRequest({ kind: 'pof.chunk-request', id: 1, sha256: SHA, extra: 1 })).toBe(false);
    expect(isChunkRequest({ kind: 'pof.chunk-reply', id: 1, sha256: SHA })).toBe(false);
    expect(isChunkRequest({ kind: 'pof.chunk-request', id: -1, sha256: SHA })).toBe(false);
    expect(isChunkRequest({ kind: 'pof.chunk-request', id: 1.5, sha256: SHA })).toBe(false);
    expect(isChunkRequest({ kind: 'pof.chunk-request', id: 1, sha256: SHA.toUpperCase() })).toBe(false);
    expect(isChunkRequest({ kind: 'pof.chunk-request', id: 1, sha256: SHA.slice(1) })).toBe(false);
    expect(isChunkRequest({ kind: 'pof.chunk-request', id: 1, sha256: SHA, range: { ...range, offset: -1 } })).toBe(false);
    expect(isChunkRequest({ kind: 'pof.chunk-request', id: 1, sha256: SHA, range: { ...range, bytes: 19 } })).toBe(false);
    expect(isChunkRequest({ kind: 'pof.chunk-request', id: 1, sha256: SHA, range: { ...range, levels: [{ offset: 9, bytes: 2, sha256: SHA }] } })).toBe(false);
    expect(isChunkRequest({ kind: 'pof.chunk-request', id: 1, sha256: SHA, range: { ...range, levels: [{ offset: 10, bytes: 2, sha256: SHA, x: 1 }] } })).toBe(false);
    expect(isChunkRequest({ kind: 'pof.chunk-request', id: 1, sha256: SHA, range: { ...range, extra: true } })).toBe(false);
    expect(isChunkRequest(null)).toBe(false);

    expect(isChunkReply({ kind: 'pof.chunk-reply', id: 1, ok: true, bytes: new ArrayBuffer(4) })).toBe(true);
    expect(isChunkReply({ kind: 'pof.chunk-reply', id: 1, ok: false, reason: 'hash', detail: 'level 2' })).toBe(true);
    expect(isChunkReply({ kind: 'pof.chunk-reply', id: 1, ok: true, bytes: new Uint8Array(4) })).toBe(false);
    expect(isChunkReply({ kind: 'pof.chunk-reply', id: 1, ok: true, bytes: new ArrayBuffer(4), reason: 'hash' })).toBe(false);
    expect(isChunkReply({ kind: 'pof.chunk-reply', id: 1, ok: false, reason: 'other', detail: '' })).toBe(false);
    expect(isChunkReply({ kind: 'pof.chunk-reply', id: -2, ok: false, reason: 'missing', detail: '' })).toBe(false);
    expect(isChunkReply({ kind: 'pof.chunk-request', id: 1, ok: true, bytes: new ArrayBuffer(4) })).toBe(false);
  });

  it('memoryChunks serves a range and refuses a wrong hash', async () => {
    const { descriptor: d } = textures.quad16;
    const blob = textureBlob('quad16');
    const source = memoryChunks(new Map([[d.sha256, blob], [SHA, blob]]));
    const s = suffixRange(d, 1);
    if (!s) throw new Error('no suffix');
    const r = { ...s, levels: d.levels.slice(1) };
    const got = await source.get(d.sha256, r);
    expect(got).toEqual(blob.subarray(s.offset, s.offset + s.bytes));
    expect(got.buffer).not.toBe(blob.buffer);
    const whole = await source.get(d.sha256);
    expect(whole).toEqual(blob);
    expect(whole.buffer).not.toBe(blob.buffer);

    await expect(source.get(d.sha256, { ...r, levels: [{ ...r.levels[0], sha256: SHA }, ...r.levels.slice(1)] })).rejects.toThrow(/^hash/);
    await expect(source.get(SHA)).rejects.toThrow(/^hash/);
    await expect(source.get('c'.repeat(64))).rejects.toThrow(/^missing/);
    await expect(source.get(d.sha256, { offset: d.bytes - 4, bytes: 8, levels: [{ offset: d.bytes - 4, bytes: 8, sha256: SHA }] })).rejects.toThrow(/^range/);
  });
});
