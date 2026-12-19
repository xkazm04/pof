import { describe, expect, it } from 'vitest';
import { readKtx2Info } from '@pof-std/engine-world';

const ID = [0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a];

/** A KTX2 file: identifier, header, level index, then `dataBytes` of level data. */
function build(opts: { levels?: [bigint, bigint, bigint][]; scheme?: number; width?: number; levelCount?: number; dataBytes?: number } = {}): Uint8Array {
  const levels = opts.levels ?? [[200n, 64n, 64n], [136n, 48n, 48n], [120n, 16n, 16n]];
  const levelCount = opts.levelCount ?? levels.length;
  const dataBytes = opts.dataBytes ?? 280;
  const out = new Uint8Array(80 + 24 * levels.length + dataBytes);
  out.set(ID, 0);
  const dv = new DataView(out.buffer);
  dv.setUint32(12, 157, true); // vkFormat
  dv.setUint32(16, 1, true); // typeSize
  dv.setUint32(20, opts.width ?? 8, true);
  dv.setUint32(24, 8, true);
  dv.setUint32(40, levelCount, true);
  dv.setUint32(44, opts.scheme ?? 2, true);
  levels.forEach(([o, b, u], i) => {
    dv.setBigUint64(80 + i * 24, o, true);
    dv.setBigUint64(88 + i * 24, b, true);
    dv.setBigUint64(96 + i * 24, u, true);
  });
  return out;
}

describe('readKtx2Info', () => {
  it('reads the header and the level index in index order', () => {
    const r = readKtx2Info(build());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.vkFormat).toBe(157);
    expect(r.value.width).toBe(8);
    expect(r.value.height).toBe(8);
    expect(r.value.levelCount).toBe(3);
    expect(r.value.supercompression).toBe('zstd');
    expect(r.value.levels).toEqual([
      { offset: 200, bytes: 64, uncompressedBytes: 64 },
      { offset: 136, bytes: 48, uncompressedBytes: 48 },
      { offset: 120, bytes: 16, uncompressedBytes: 16 },
    ]);
  });
  it('maps supercompression schemes', () => {
    const scheme = (s: number) => {
      const r = readKtx2Info(build({ scheme: s }));
      return r.ok ? r.value.supercompression : r.reason;
    };
    expect(scheme(0)).toBe('none');
    expect(scheme(2)).toBe('zstd');
    expect(scheme(1)).toBe('other');
  });
  it('refuses a changed identifier', () => {
    const b = build();
    b[1] = 0x00;
    expect(readKtx2Info(b)).toMatchObject({ ok: false, reason: 'bad-magic' });
  });
  it('refuses a buffer cut short', () => {
    expect(readKtx2Info(build().subarray(0, 40))).toMatchObject({ ok: false, reason: 'truncated' });
    expect(readKtx2Info(build().subarray(0, 80 + 24 * 2 + 5))).toMatchObject({ ok: false, reason: 'truncated' });
    expect(readKtx2Info(new Uint8Array(0))).toMatchObject({ ok: false, reason: 'truncated' });
  });
  it('refuses a level past the end of the buffer', () => {
    const b = build({ levels: [[200n, 64n, 64n]], dataBytes: 100 }); // data ends at 80+24+100 = 204
    expect(readKtx2Info(b)).toMatchObject({ ok: false, reason: 'bad-length' });
  });
  it('refuses 64-bit offsets and lengths that are not safe integers', () => {
    const big = BigInt(Number.MAX_SAFE_INTEGER);
    expect(readKtx2Info(build({ levels: [[big, 1n, 1n]] }))).toMatchObject({ ok: false, reason: 'bad-length' });
    expect(readKtx2Info(build({ levels: [[0n, 2n ** 64n - 1n, 1n]] }))).toMatchObject({ ok: false, reason: 'bad-length' });
    expect(readKtx2Info(build({ levels: [[120n, 1n, 2n ** 63n]] }))).toMatchObject({ ok: false, reason: 'bad-length' });
  });
  it('refuses zero sizes and zero levels', () => {
    expect(readKtx2Info(build({ width: 0 }))).toMatchObject({ ok: false, reason: 'bad-length' });
    expect(readKtx2Info(build({ levels: [], levelCount: 0 }))).toMatchObject({ ok: false, reason: 'bad-length' });
  });
});
