import { describe, expect, it } from 'vitest';
import { decodeResources, encodeResources, type ResourceBatch } from '../src/index.ts';

const sample = (): ResourceBatch => ({
  seq: 3,
  commands: [
    { op: 'createMesh', id: 7, positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), indices: new Uint32Array([0, 1, 2]) },
    { op: 'createMaterial', id: 9, baseColor: [10, 20, 30, 255] },
    { op: 'release', kind: 'mesh', id: 7 },
    { op: 'release', kind: 'material', id: 9 },
  ],
});

describe('resource codec', () => {
  it('round-trips every command kind', () => {
    const r = decodeResources(encodeResources(sample()));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.seq).toBe(3);
    expect(r.value.commands.length).toBe(4);
    const mesh = r.value.commands[0];
    expect(mesh.op).toBe('createMesh');
    if (mesh.op !== 'createMesh') return;
    expect(mesh.id).toBe(7);
    expect(Array.from(mesh.positions)).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    expect(Array.from(mesh.indices)).toEqual([0, 1, 2]);
    expect(r.value.commands[1]).toEqual({ op: 'createMaterial', id: 9, baseColor: [10, 20, 30, 255] });
    expect(r.value.commands[2]).toEqual({ op: 'release', kind: 'mesh', id: 7 });
    expect(r.value.commands[3]).toEqual({ op: 'release', kind: 'material', id: 9 });
  });

  it('writes the PRS1 magic, little-endian, and an empty batch is 12 bytes', () => {
    const bytes = new Uint8Array(encodeResources({ seq: 1, commands: [] }));
    expect(bytes.length).toBe(12);
    expect(Array.from(bytes.slice(0, 4))).toEqual([0x50, 0x52, 0x53, 0x31]);
  });

  it('refuses a bad magic', () => {
    const buf = encodeResources(sample());
    new DataView(buf).setUint32(0, 0, true);
    expect(decodeResources(buf)).toEqual({ ok: false, reason: 'bad-magic' });
  });

  it('refuses truncated buffers at every length', () => {
    const buf = encodeResources(sample());
    for (let n = 0; n < buf.byteLength; n++) {
      const r = decodeResources(buf.slice(0, n));
      expect(r.ok).toBe(false);
    }
    expect(decodeResources(buf.slice(0, 5))).toEqual({ ok: false, reason: 'truncated' });
  });

  it('refuses trailing bytes and unknown ops', () => {
    const buf = encodeResources(sample());
    const longer = new Uint8Array(buf.byteLength + 4);
    longer.set(new Uint8Array(buf));
    expect(decodeResources(longer.buffer)).toEqual({ ok: false, reason: 'bad-length' });
    const bad = encodeResources({ seq: 1, commands: [{ op: 'release', kind: 'mesh', id: 1 }] });
    new DataView(bad).setUint32(12, 99, true);
    expect(decodeResources(bad)).toEqual({ ok: false, reason: 'bad-length' });
  });

  it('refuses a mesh count that runs past the buffer', () => {
    const buf = encodeResources(sample());
    new DataView(buf).setUint32(12 + 8, 0xffffff, true);
    expect(decodeResources(buf)).toEqual({ ok: false, reason: 'truncated' });
  });
});
