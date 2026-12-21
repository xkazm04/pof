import { describe, expect, it } from 'vitest';
import { frameViolation, jointsOf, normalsOf, positionsOf, weightsOf } from '@pof-std/engine-render3d';
import { bareActor } from '../src/rollActor.ts';
import { actorMesh, daylight, follow, stage } from '../src/rollStage.ts';

describe('the daylight motion stage', () => {
  const actor = bareActor();

  it('keeps the joint assignments and smooth normals through skin1 encoding', () => {
    const encoded = actorMesh(actor);
    expect(encoded.layout).toBe('skin1');
    expect(jointsOf(encoded)).toEqual(actor.mesh.joints);
    expect(weightsOf(encoded)).toEqual(actor.mesh.weights);
    const normals = normalsOf(encoded)!;
    const positions = positionsOf(encoded);
    expect(normals.every((v, i) => Math.abs(v - actor.mesh.normals[i]) < 0.01)).toBe(true);
    expect(positions.every((v, i) => Math.abs(v - actor.mesh.positions[i]) < 0.00002)).toBe(true);
  });

  it('rejects a light bake for the wrong number of vertices', () => {
    expect(()=>stage(actor,undefined,new Uint8Array(4))).toThrow(/garment/);
  });

  it('builds valid lit frames with the actor as a caster for all three shots', () => {
    const { handle } = stage(actor);
    for (const angle of ['side', 'gameplay', 'front'] as const) {
      const frame = daylight(follow(angle, 44), { width: 1920, height: 1080 }, 44, handle, 'stylised-v1', 1);
      expect(frameViolation(frame, { maxTextureSize: 4096 })).toBeUndefined();
      expect(frame.shadow!.draw.handles).toEqual(Uint32Array.of(handle));
    }
  });
});
