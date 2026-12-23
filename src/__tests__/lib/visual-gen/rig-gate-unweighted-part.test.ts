// @vitest-environment node
/** A part of a skinned character that carries no weights at all stays behind when the skeleton moves. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { parseGlbRig, scoreRig } from '@/lib/visual-gen/rig-gate';

const RIGGED = join(process.cwd(), 'src', '__tests__', 'fixtures', 'rig', 'skintokens_cube_rigged.glb');

/** The real rigged cube with one more primitive on the same mesh that has positions and no weights. */
function withUnweightedPart(): Buffer {
  const glb = readFileSync(RIGGED);
  const len = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + len).toString('utf8'));
  json.meshes[0].primitives.push({ attributes: { POSITION: json.meshes[0].primitives[0].attributes.POSITION } });
  for (const node of json.nodes) if (node.mesh === 0) node.skin = 0;
  const body = Buffer.from(JSON.stringify(json));
  const chunk = Buffer.concat([body, Buffer.alloc((4 - (body.length % 4)) % 4, 0x20)]);
  const head = Buffer.from(glb.subarray(0, 20));
  head.writeUInt32LE(chunk.length, 12);
  const out = Buffer.concat([head, chunk, glb.subarray(20 + len)]);
  out.writeUInt32LE(out.length, 8);
  return out;
}

describe('rig gate: a skinned mesh with an unweighted part', () => {
  it('fails, and counts the part as vertices with no weight', () => {
    const facts = parseGlbRig(withUnweightedPart());
    expect(facts).toMatchObject({ vertexCount: 48, zeroWeightVertices: 24 });
    const verdict = scoreRig(facts);
    expect(verdict.pass).toBe(false);
    expect(verdict.failures.join(' ')).toContain('24 of 48 vertices carry no weight');
  });

  it('the same cube without the extra part still passes', () => {
    expect(scoreRig(parseGlbRig(readFileSync(RIGGED))).pass).toBe(true);
  });
});

/** The rigged cube plus one mesh of its own that has no skin, hung under `parent` (none = scene root). */
function withStaticMesh(parent?: 'joint'): Buffer {
  const glb = readFileSync(RIGGED);
  const len = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + len).toString('utf8'));
  json.meshes.push({ primitives: [{ attributes: { POSITION: json.meshes[0].primitives[0].attributes.POSITION } }] });
  json.nodes.push({ name: 'extra', mesh: json.meshes.length - 1 });
  if (parent) {
    const joint = json.nodes[json.skins[0].joints[0]];
    joint.children = [...(joint.children ?? []), json.nodes.length - 1];
  }
  const body = Buffer.from(JSON.stringify(json));
  const chunk = Buffer.concat([body, Buffer.alloc((4 - (body.length % 4)) % 4, 0x20)]);
  const head = Buffer.from(glb.subarray(0, 20));
  head.writeUInt32LE(chunk.length, 12);
  const out = Buffer.concat([head, chunk, glb.subarray(20 + len)]);
  out.writeUInt32LE(out.length, 8);
  return out;
}

describe('rig gate: a mesh in the file that follows no bone', () => {
  it('is named in a warning, because the verdict does not cover it', () => {
    const verdict = scoreRig(parseGlbRig(withStaticMesh()));
    expect(verdict.pass).toBe(true);
    expect(verdict.warnings.join(' ')).toMatch(/1 mesh\(es\).*follow no bone/);
  });

  it('is fine when it hangs from a bone, like a sword in a hand', () => {
    expect(scoreRig(parseGlbRig(withStaticMesh('joint'))).warnings.join(' ')).not.toMatch(/follow no bone/);
  });
});
