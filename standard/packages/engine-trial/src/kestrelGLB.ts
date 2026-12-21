/**
 * Offline reader for the Kestrel exchange profile. One embedded buffer,
 * one skin and dense accessors. Resolve node ids through the skin, never
 * through the order of the scene roots. Reject other encodings explicitly.
 */
import type { Quat, Vec3 } from '@pof-std/engine-motion';

interface Node {
  name: string;
  children?: number[];
  rotation?: Quat;
  translation?: Vec3;
  scale?: Vec3;
  matrix?: number[];
  mesh?: number;
  skin?: number;
}

interface Document {
  buffers: { byteLength: number; uri?: string }[];
  bufferViews: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }[];
  accessors: {
    bufferView: number; type: string; byteOffset?: number; count: number;
    componentType: number; normalized?: boolean; sparse?: unknown;
  }[];
  skins: { joints: number[]; inverseBindMatrices: number }[];
  nodes: Node[];
  meshes: {
    primitives: { attributes: Record<string,number>; indices: number; material: number; mode?: number }[];
  }[];
  materials: {
    pbrMetallicRoughness: { baseColorTexture: { index: number }; metallicRoughnessTexture: { index: number } };
    normalTexture: { index: number };
  }[];
  textures: { source: number }[];
  images: { bufferView: number; mimeType: string }[];
}

export function readKestrel(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u32 = (offset: number) => view.getUint32(offset,true);
  if (bytes.length<28 || u32(0)!==0x46546c67 || u32(4)!==2 || u32(8)!==bytes.length || u32(16)!==0x4e4f534a) {
    throw new Error('Expected a GLB 2.0 file');
  }
  const end = 20+u32(12);
  if (end+8>bytes.length || u32(end+4)!==0x004e4942 || end+8+u32(end)!==bytes.length) {
    throw new Error('Expected a single BIN chunk');
  }
  const doc: Document = JSON.parse(new TextDecoder().decode(bytes.subarray(20,end)));
  const bin = bytes.subarray(end+8);
  if (doc.buffers.length!==1 || doc.buffers[0].uri || doc.buffers[0].byteLength>bin.length) {
    throw new Error('Kestrel needs an embedded buffer');
  }
  function slice(id: number) {
    const b = doc.bufferViews[id], o = b.byteOffset ?? 0;
    if (b.buffer || b.byteStride || o<0 || b.byteLength<0 || o+b.byteLength>doc.buffers[0].byteLength) {
      throw new Error('Unsupported or truncated view '+id);
    }
    return bin.subarray(o,o+b.byteLength);
  }
  function array(id: number, type: 'VEC2'|'VEC3'|'VEC4'|'MAT4'|'SCALAR', code: number, size?: number) {
    const a = doc.accessors[id];
    if (a.type!==type || a.componentType!==code || a.normalized || a.sparse || !a.count ||
        (size!==undefined && size!==a.count)) throw new Error('Unsupported accessor '+id);
    const n = a.count*({ SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16 })[type];
    const data = slice(a.bufferView), start = a.byteOffset ?? 0;
    const ctor = code===5126 ? Float32Array : code===5123 ? Uint16Array : Uint8Array;
    if (start<0 || start+n*ctor.BYTES_PER_ELEMENT>data.length) throw new RangeError('Short accessor '+id);
    const buffer = data.buffer;
    if (!(buffer instanceof ArrayBuffer)) throw new Error('Expected an owned GLB buffer');
    const result = new ctor(buffer,data.byteOffset+start,n);
    if (!result.every(Number.isFinite)) throw new Error('Invalid accessor '+id);
    return result;
  }

  if (doc.skins.length!==1 || doc.materials.length!==1) throw new Error('Expected one skin and one material');
  const { joints, inverseBindMatrices } = doc.skins[0];
  const ibm = array(inverseBindMatrices,'MAT4',5126,joints.length);
  const parents = new Map<number,number>();
  joints.forEach((id,i) => {
    for (const child of doc.nodes[id].children ?? []) parents.set(child,i);
  });
  const skeleton = joints.map((id,i) => {
    const { name,translation,rotation,scale,matrix } = doc.nodes[id];
    if (matrix || scale?.some(x=>x!==1)) throw new Error('Expected a rigid rest frame for '+name);
    return { name, parent:parents.get(id) ?? -1, translation, rotation, inverse:ibm.subarray(16*i,16*i+16) };
  });
  const lods = [0,1,2].map(level => {
    const node = doc.nodes.find(n=>n.name==='Kestrel_LOD'+level);
    if (!node || node.skin!==0 || node.mesh===undefined || node.matrix || node.scale || node.translation || node.rotation) {
      throw new Error('Expected an untransformed mesh at level '+level);
    }
    const { primitives } = doc.meshes[node.mesh];
    const p = primitives[0];
    if (primitives.length!==1 || p.material!==0 || (p.mode ?? 4)!==4) throw new Error('Expected a single triangle primitive');
    const attr = p.attributes;
    const positions = array(attr.POSITION,'VEC3',5126);
    const count = positions.length/3, indices = array(p.indices,'SCALAR',5123);
    const influences = array(attr.JOINTS_0,'VEC4',5121,count);
    if (indices.length%3 || indices.some(i=>i>=count) || influences.some(i=>i>=joints.length)) {
      throw new RangeError('Invalid index in level '+level);
    }
    return {
      positions, indices, influences,
      normals:array(attr.NORMAL,'VEC3',5126,count),
      tangents:array(attr.TANGENT,'VEC4',5126,count),
      uv:array(attr.TEXCOORD_0,'VEC2',5126,count),
      weights:array(attr.WEIGHTS_0,'VEC4',5126,count),
    };
  });
  const { pbrMetallicRoughness:pbr, normalTexture } = doc.materials[0];
  const images = [pbr.baseColorTexture,normalTexture,pbr.metallicRoughnessTexture].map(({ index }) => {
    const image = doc.images[doc.textures[index].source];
    if (image.mimeType!=='image/png') throw new Error('Expected a PNG');
    return slice(image.bufferView);
  });
  return { skeleton, lods, images };
}
