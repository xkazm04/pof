/**
 * The frame-side helpers that keep a silent page from hanging (finding S6-I3), as far as Node can run them: the decode
 * service's wall clock. The clients of the host's services and the progress messages need a page; `worldHarness.test.ts`
 * covers those in a browser.
 */
import { describe, expect, it } from 'vitest';
import type { HeightfieldResource, MeshResource, TextureResource } from '@pof-std/contracts';
import type { DecodeService, DecodedMeshes, DecodedTexture } from '@pof-std/engine-stream';
import { withDecodeClock } from '../harness/worldClient.ts';

const TEXTURE = { sha256: 'ab'.repeat(32) } as TextureResource;
const MESH = { sha256: 'cd'.repeat(32) } as MeshResource;
const FIELD = { sha256: 'ef'.repeat(32) } as HeightfieldResource;
const texture: DecodedTexture = { levels: [], width: 4, height: 4, ms: { inflate: 0, transcode: 0 }, workMs: 0 };
const meshes = { radius: 1, ms: 0 } as DecodedMeshes;
const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** A decode service whose every call answers after `ms`, or never (`undefined`), counting its calls and closes. */
function service(ms: number | undefined): DecodeService & { calls: number; closed: number } {
  const answer = <T>(v: T): Promise<T> => (ms === undefined ? new Promise<T>(() => {}) : pause(ms).then(() => v));
  const s = {
    calls: 0, closed: 0,
    texture: () => (s.calls++, answer(texture)), mesh: () => (s.calls++, answer(meshes)), terrain: () => (s.calls++, answer(meshes)),
    close: () => void s.closed++,
  };
  return s;
}

describe('withDecodeClock', () => {
  it('a decode that never answers rejects within the clock, naming what it was, so the request fails instead of hanging its tick', async () => {
    const never = withDecodeClock(service(undefined), 30);
    const t0 = performance.now();
    await expect(never.texture(new Uint8Array(1), true, TEXTURE, 2, 'bc7')).rejects.toThrow(`decode: timeout: the decode service did not answer texture ${TEXTURE.sha256} from level 2 within 30 ms`);
    await expect(never.mesh(new Uint8Array(1), MESH)).rejects.toThrow(`decode: timeout: the decode service did not answer mesh ${MESH.sha256} within 30 ms`);
    await expect(never.terrain(new Uint8Array(1), FIELD, { stride: 1, skirtMetres: 0 })).rejects.toThrow(`decode: timeout: the decode service did not answer heightfield ${FIELD.sha256} within 30 ms`);
    // Three clocks of 30 ms, one after the other: it waited for them, and not much longer.
    expect(performance.now() - t0).toBeGreaterThanOrEqual(80);
    expect(performance.now() - t0).toBeLessThan(2000);
  });

  it('an answer inside the clock is passed through unchanged, and so is the service\'s own rejection', async () => {
    const inner = service(1);
    const s = withDecodeClock(inner, 1000);
    expect(await s.texture(new Uint8Array(1), true, TEXTURE, 0, 'bc7')).toBe(texture);
    expect(await s.mesh(new Uint8Array(1), MESH)).toBe(meshes);
    expect(inner.calls).toBe(2);
    const failing: DecodeService = { ...service(1), texture: () => Promise.reject(new Error(`texture ${TEXTURE.sha256} level 0: Basis could not transcode`)) };
    await expect(withDecodeClock(failing, 1000).texture(new Uint8Array(1), true, TEXTURE, 0, 'bc7')).rejects.toThrow(/level 0: Basis could not transcode/);
    s.close();
    expect(inner.closed).toBe(1);
  });

  it('an answer that arrives after the clock is dropped: the call stays rejected', async () => {
    const late = withDecodeClock(service(60), 20);
    const call = late.mesh(new Uint8Array(1), MESH);
    await expect(call).rejects.toThrow(/^decode: timeout/);
    await pause(80);
    await expect(call).rejects.toThrow(/^decode: timeout/);
  });
});
