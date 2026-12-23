/**
 * Tier-1 rig gate — the free, deterministic check that a produced rig is STRUCTURALLY
 * usable, in the same spirit as `mesh-critique.ts` for geometry.
 *
 * The question it answers is narrow and worth stating plainly: *can this skeleton
 * actually deform this mesh?* A vertex with no weight will not follow any bone; weights
 * that do not sum to 1 scale the vertex as the skeleton moves; a negative or NaN weight
 * corrupts the skin. Those are DEFINITIONAL failures, not tuned thresholds — which is
 * what makes them safe to gate on.
 *
 * What it explicitly does NOT judge is whether the skeleton is ANATOMICALLY sensible for
 * the creature: whether 28 joints land at plausible limbs, whether the spine bends where
 * a spine should. That needs a posed render and a critique pass, and calling a
 * structurally-valid rig a "good rig" would be exactly the overclaim this gate exists to
 * avoid.
 *
 * 2026-09-07 — one half of that WAS free after all, and its absence was a real defect.
 * Judging where a joint SITS needs a render; establishing whether it EXISTS needs only
 * its name, which lives in the same glTF JSON chunk this file already decodes. Until now
 * the parser never read `nodes`, so a rig with perfect weights and no finger bones scored
 * 100/pass — and a character with no finger bones cannot close a hand around a prop.
 * `jointNames` now carries the names and {@link scoreRig} takes an optional
 * {@link RigExpectation}; the vocabulary and the morphology tables live in
 * `skeleton-profiles.ts`. Note what the naming buys beyond the group check: real
 * SkinTokens output names its joints `bone_0…bone_N`, and an anonymously-named skeleton
 * cannot be retargeted at all, because both the IK Retargeter and every third-party clip
 * library match bones BY NAME.
 *
 * 2026-09-07 (second pass) — the same blindness, one channel over. A skeleton moves a
 * character's BODY; a character's FACE is moved by morph targets (glTF's name for blend
 * shapes), which live in `meshes[].primitives[].targets` and were never read either. So a
 * head that cannot blink, speak or change expression — because the mesh declares no morph
 * channel at all — scored exactly the same 100/pass as one that can. Measured across every
 * GLB PoF has ever produced: **52 of 52 carry zero morph targets**, so the asset side of
 * the `Facial / Lipsync` pipeline gap is not merely unbuilt, it is unmeasured. `morphTargetCount`
 * now records it on every gate, and a {@link RigExpectation} can require the channel.
 *
 * Baseline captured from real `skin-tokens.cpp` output on 2026-09-07 (see
 * docs/research/skintokens-rigging-spec.md):
 *
 *   bestiary_grunt  28 joints / 26,788 verts  weight sums min=max=mean=1.0  0 orphans
 *   cube            6 joints  /     24 verts  weight sums min=max=mean=1.0  0 orphans
 *
 * Parsing is done here rather than through Blender or trimesh: a rig lives entirely in
 * the glTF JSON chunk plus two accessors, so a spawn would cost seconds and a dependency
 * for something that is a few hundred bytes of buffer reading.
 */
import { readFileSync } from 'node:fs';
import { bindRigToPreset, type RigBinding } from './rig-binding';
import { getRigPreset } from './rig-presets';
import {
  checkBoneGroups,
  classifyNaming,
  type RigExpectation,
} from './skeleton-profiles';

export type { RigExpectation } from './skeleton-profiles';

/** Structural facts read off a GLB. No judgement — {@link scoreRig} does that. */
export interface RigFacts {
  hasSkin: boolean;
  /** Joints the skin DECLARES. */
  jointCount: number;
  /**
   * The declared joints' names, in `skins[0].joints` order.
   *
   * `undefined` means the names were NOT READ — a facts record captured before this field
   * existed — which is deliberately distinct from `[]` (read, and there are no joints).
   * An expectation cannot be graded against `undefined` and must not silently pass.
   */
  jointNames?: string[];
  /** Distinct joints any vertex actually has a non-zero weight for. */
  referencedJoints: number;
  hasInverseBindMatrices: boolean;
  vertexCount: number;
  /** Vertices whose weights sum to ~0 — they follow nothing. */
  zeroWeightVertices: number;
  negativeWeights: number;
  /** NaN/Infinity weights. */
  nonFiniteWeights: number;
  /**
   * Non-zero influences naming a joint index the skin does not declare; such a vertex binds
   * to a bone that does not exist. `undefined` on a facts record captured before this field.
   */
  outOfRangeJointRefs?: number;
  /** Largest number of non-zero influences on any single vertex. */
  maxInfluences: number;
  weightSumMin: number;
  weightSumMax: number;
  weightSumMean: number;
  /**
   * Morph-target (blend-shape) channels the mesh declares — the ONLY way a glTF character
   * deforms its face. Counted as the maximum over every mesh's primitives, not summed:
   * glTF requires all primitives of one mesh to declare the same targets, and a
   * face-capable character arrives as SEPARATED shells (head, teeth, tongue, brows), so
   * summing would multiply one channel set by the number of pieces it is split across.
   *
   * `undefined` means NOT READ — a facts record captured before this field existed — and
   * is deliberately distinct from `0` (read, and the mesh has no facial channel at all).
   * An expectation cannot be graded against `undefined` and must not silently pass.
   */
  morphTargetCount?: number;
  /** Names from `meshes[].extras.targetNames`, deduped. Empty means declared-but-unnamed. */
  morphTargetNames?: string[];
  /**
   * Meshes a node binds to a skin other than `skins[0]`. They are NOT graded (the facts are
   * single-skin: `jointCount` and `jointNames` come from `skins[0]`), so the count is carried
   * for {@link scoreRig} to name them rather than let the verdict read as covering the file.
   * `undefined` means NOT READ.
   */
  ungradedMeshes?: number;
  /**
   * Meshes with no skin and no weights that do not hang from a bone either: they stay where they
   * are when the skeleton moves. A mesh under a bone (a sword in a hand) follows it and is not
   * counted. `undefined` means NOT READ.
   */
  looseMeshes?: number;
  /**
   * Largest quantization step of the weight accessors read: 1/255 for 8-bit, 1/65535 for
   * 16-bit, 0 for float. `undefined` means NOT READ and is treated as float (strict).
   */
  weightQuantStep?: number;
}

export interface RigVerdict {
  pass: boolean;
  /** 0-100. 100 is a clean rig; warnings deduct, failures floor it at 0. */
  score: number;
  /** Reasons the rig is unusable. Non-empty means `pass: false`. */
  failures: string[];
  /** Real defects that do not make the rig unusable. */
  warnings: string[];
  /** Present only when `expect.target` named a known preset — see `rig-binding.ts`. */
  binding?: RigBinding;
}

export interface RigGateResult {
  /** Whether the file could be READ and parsed — not whether the rig passed. */
  ok: boolean;
  error?: string;
  facts?: RigFacts;
  verdict?: RigVerdict;
}

const GLTF_MAGIC = 0x46546c67; // 'glTF'
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

/** glTF componentType → typed-array reader. */
const COMPONENT = {
  5120: { size: 1, read: (d: DataView, o: number) => d.getInt8(o) },
  5121: { size: 1, read: (d: DataView, o: number) => d.getUint8(o) },
  5122: { size: 2, read: (d: DataView, o: number) => d.getInt16(o, true) },
  5123: { size: 2, read: (d: DataView, o: number) => d.getUint16(o, true) },
  5125: { size: 4, read: (d: DataView, o: number) => d.getUint32(o, true) },
  5126: { size: 4, read: (d: DataView, o: number) => d.getFloat32(o, true) },
} as const;

const NCOMP: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

interface Gltf {
  meshes?: {
    primitives: { attributes: Record<string, number>; targets?: Record<string, number>[] }[];
    extras?: { targetNames?: unknown };
  }[];
  nodes?: { name?: string; mesh?: number; skin?: number; children?: number[] }[];
  skins?: { joints: number[]; inverseBindMatrices?: number }[];
  accessors?: { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string; normalized?: boolean }[];
  bufferViews?: { byteOffset?: number; byteLength: number; byteStride?: number }[];
}

/**
 * Read rig facts from GLB bytes. Throws only when the bytes are not a GLB at all — an
 * unrigged mesh is a legitimate answer (`hasSkin: false`), not an error, because
 * "this asset was never rigged" is precisely one of the things the gate must report.
 */
export function parseGlbRig(buffer: Buffer): RigFacts {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  if (buffer.byteLength < 12 || view.getUint32(0, true) !== GLTF_MAGIC) {
    throw new Error('not a binary glTF (.glb): missing glTF magic');
  }
  let json: Gltf | undefined;
  let bin: Buffer | undefined;
  let off = 12;
  while (off + 8 <= buffer.byteLength) {
    const len = view.getUint32(off, true);
    const type = view.getUint32(off + 4, true);
    const start = off + 8;
    // A chunk that overruns the file is damage. Skipping it would drop the BIN chunk and
    // report a rigged character as "never rigged", which is a verdict on the wrong thing.
    if (start + len > buffer.byteLength) {
      throw new Error(`truncated .glb: a chunk declares ${len} bytes at offset ${start} but the file is ${buffer.byteLength} bytes`);
    }
    if (type === CHUNK_JSON) json = JSON.parse(buffer.subarray(start, start + len).toString('utf8')) as Gltf;
    else if (type === CHUNK_BIN) bin = buffer.subarray(start, start + len);
    off = start + len;
  }
  if (!json) throw new Error('not a binary glTF (.glb): no JSON chunk');

  // Read across EVERY mesh, before the single-primitive skin read below: the facial
  // channel of a character built from separated shells need not live on `meshes[0]`.
  let morphTargetCount = 0;
  const morphNames = new Set<string>();
  for (const mesh of json.meshes ?? []) {
    for (const p of mesh.primitives ?? []) {
      if (p.targets) morphTargetCount = Math.max(morphTargetCount, p.targets.length);
    }
    const names = mesh.extras?.targetNames;
    if (Array.isArray(names)) for (const n of names) morphNames.add(String(n));
  }
  const morphTargetNames = [...morphNames];

  const empty: RigFacts = {
    hasSkin: false, jointCount: 0, jointNames: [], referencedJoints: 0, hasInverseBindMatrices: false,
    vertexCount: 0, zeroWeightVertices: 0, negativeWeights: 0, nonFiniteWeights: 0,
    outOfRangeJointRefs: 0, maxInfluences: 0, weightSumMin: 0, weightSumMax: 0, weightSumMean: 0,
    morphTargetCount, morphTargetNames,
  };

  // Every primitive that can move with skins[0]. A character split into body, hair and
  // cloth shells carries several, and each one's weights are this gate's question. A mesh
  // a node binds to a DIFFERENT skin indexes that skin's joints, so reading it here would
  // grade it against the wrong joint list.
  const boundSkin = new Map<number, number | undefined>();
  for (const node of json.nodes ?? []) {
    if (node.mesh !== undefined) boundSkin.set(node.mesh, node.skin);
  }
  const primitives = (json.meshes ?? []).flatMap((mesh, index) => {
    const bound = boundSkin.get(index);
    return bound === undefined || bound === 0 ? (mesh.primitives ?? []).map((p) => ({ ...p, bound })) : [];
  });
  const ungradedMeshes = (json.meshes ?? []).filter((_, index) => {
    const bound = boundSkin.get(index);
    return bound !== undefined && bound !== 0;
  }).length;
  empty.ungradedMeshes = ungradedMeshes;
  const underBone = new Set<number>();
  const walk = [...(json.skins?.[0]?.joints ?? [])];
  for (let at = walk.pop(); at !== undefined; at = walk.pop()) {
    if (underBone.has(at)) continue;
    underBone.add(at);
    walk.push(...(json.nodes?.[at]?.children ?? []));
  }
  const looseMeshes = (json.nodes ?? []).filter((node, i) =>
    node.mesh !== undefined && node.skin === undefined && !underBone.has(i)
    && (json.meshes?.[node.mesh]?.primitives ?? []).every((p) => p.attributes.WEIGHTS_0 === undefined)).length;
  if (primitives.length === 0) return empty;

  const readAccessor = (index: number | undefined): number[][] | null => {
    if (index === undefined || !json.accessors || !json.bufferViews || !bin) return null;
    const a = json.accessors[index];
    const bv = json.bufferViews[a.bufferView];
    const comp = COMPONENT[a.componentType as keyof typeof COMPONENT];
    const n = NCOMP[a.type];
    if (!comp || !n) return null;
    const base = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const stride = bv.byteStride ?? comp.size * n;
    const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
    const rows: number[][] = [];
    for (let i = 0; i < a.count; i++) {
      const row: number[] = [];
      for (let c = 0; c < n; c++) row.push(comp.read(dv, base + i * stride + c * comp.size));
      rows.push(row);
    }
    return rows;
  };

  const skin = json.skins?.[0];

  // Integer weight encodings are normalized fractions of their max; float ones are used
  // as-is. Without this an 8-bit-weight rig would read as sums of ~255 and fail.
  const scaleOf = (index: number): number => {
    const componentType = json!.accessors![index].componentType;
    return componentType === 5121 ? 1 / 255 : componentType === 5123 ? 1 / 65535 : 1;
  };
  let weightQuantStep = 0;
  // A part of the skinned mesh with no weights at all: every one of its vertices stays behind.
  let unweightedPartVertices = 0;
  const skinned = primitives.flatMap((p) => {
    const weights = readAccessor(p.attributes.WEIGHTS_0);
    const joints = readAccessor(p.attributes.JOINTS_0);
    if (!weights || !joints) {
      if (p.bound === 0) unweightedPartVertices += readAccessor(p.attributes.POSITION)?.length ?? 0;
      return [];
    }
    const weights1 = readAccessor(p.attributes.WEIGHTS_1);
    const joints1 = readAccessor(p.attributes.JOINTS_1);
    // A vertex over four influences continues in the second set, and its sum is over both.
    weightQuantStep = Math.max(weightQuantStep, scaleOf(p.attributes.WEIGHTS_0), weights1 ? scaleOf(p.attributes.WEIGHTS_1) : 0);
    const second = weights1 && joints1 ? { weights1, joints1, scale1: scaleOf(p.attributes.WEIGHTS_1) } : undefined;
    return [{ weights, joints, scale: scaleOf(p.attributes.WEIGHTS_0), second }];
  });
  if (!skin || skinned.length === 0) {
    const vertexCount = primitives.reduce((n, p) => n + (readAccessor(p.attributes.POSITION)?.length ?? 0), 0);
    return { ...empty, vertexCount };
  }

  let zeroWeightVertices = 0;
  let negativeWeights = 0;
  let nonFiniteWeights = 0;
  let maxInfluences = 0;
  let outOfRangeJointRefs = 0;
  let sumMin = Number.POSITIVE_INFINITY;
  let sumMax = Number.NEGATIVE_INFINITY;
  let sumTotal = 0;
  const referenced = new Set<number>();
  let weightedVertices = 0;

  for (const { weights, joints, scale, second } of skinned) {
    weightedVertices += weights.length;
    for (let i = 0; i < weights.length; i++) {
      const w = [...weights[i].map((v) => v * scale), ...(second?.weights1[i] ?? []).map((v) => v * second!.scale1)];
      const j = [...(joints[i] ?? []), ...(second?.joints1[i] ?? [])];
      let sum = 0;
      let influences = 0;
      for (let c = 0; c < w.length; c++) {
        const value = w[c];
        if (!Number.isFinite(value)) { nonFiniteWeights++; continue; }
        if (value < 0) negativeWeights++;
        sum += value;
        if (value > 0) {
          influences++;
          if (j[c] !== undefined) {
            if (j[c] < skin.joints.length) referenced.add(j[c]);
            else outOfRangeJointRefs++;
          }
        }
      }
      if (sum < 1e-6) zeroWeightVertices++;
      if (influences > maxInfluences) maxInfluences = influences;
      if (sum < sumMin) sumMin = sum;
      if (sum > sumMax) sumMax = sum;
      sumTotal += sum;
    }
  }
  const n = weightedVertices || 1;
  zeroWeightVertices += unweightedPartVertices;

  return {
    hasSkin: true,
    jointCount: skin.joints.length,
    // An unnamed node yields '' rather than being dropped, so the names stay index-aligned
    // with `skins[0].joints` and a partially-named skeleton is still readable.
    jointNames: skin.joints.map((j) => json!.nodes?.[j]?.name ?? ''),
    referencedJoints: referenced.size,
    hasInverseBindMatrices: skin.inverseBindMatrices !== undefined,
    vertexCount: weightedVertices + unweightedPartVertices,
    zeroWeightVertices,
    negativeWeights,
    nonFiniteWeights,
    outOfRangeJointRefs,
    maxInfluences,
    weightSumMin: Number.isFinite(sumMin) ? sumMin : 0,
    weightSumMax: Number.isFinite(sumMax) ? sumMax : 0,
    weightSumMean: sumTotal / n,
    morphTargetCount,
    morphTargetNames,
    ungradedMeshes,
    looseMeshes,
    weightQuantStep: weightQuantStep === 1 ? 0 : weightQuantStep,
  };
}

/**
 * Floor of the tolerance on the weight sum. Float weights are held to this. Integer
 * encodings get a wider band from {@link weightSumTolerance}, because one 8-bit step is
 * 3.9e-3 and a 1e-3 band cannot survive it.
 */
const WEIGHT_SUM_TOLERANCE = 1e-3;

/**
 * Tolerance for one file: the float floor, widened to two quantization steps for integer
 * weights (four influences each rounded by up to half a step is at most two steps off).
 */
function weightSumTolerance(facts: RigFacts): number {
  return Math.max(WEIGHT_SUM_TOLERANCE, 2 * (facts.weightQuantStep ?? 0));
}

/** A skeleton this thin is more likely a degenerate prediction than a real rig. */
const THIN_SKELETON_JOINTS = 2;

/**
 * Grade the facts. Pure.
 *
 * `expect` is OPTIONAL and additive: called with one argument the verdict is exactly what
 * it has always been, plus one new warning when the skeleton is anonymously named — which
 * fires today on PoF's only local rig engine, so this is live behaviour and not a table
 * waiting for a caller. Supply `expect` and the anatomy becomes a gated question: a
 * required group with no matching bone FAILS, and an expectation that cannot be READ
 * (anonymous names, or names never captured) also fails, because the alternative is
 * reporting a pass on a question the gate could not answer.
 *
 * `expect.target` (a `rig-presets.ts` id) adds the binding question: the rig's actual
 * joint names are bound to that skeleton's IK chains by `bindRigToPreset`, every chain
 * with an unbound endpoint FAILS by name, and the verdict carries `binding`. Without a
 * target the verdict has no `binding` key at all.
 */
export function scoreRig(facts: RigFacts, expect?: RigExpectation): RigVerdict {
  const failures: string[] = [];
  const warnings: string[] = [];
  let binding: RigBinding | undefined;

  if (!facts.hasSkin) {
    return {
      pass: false,
      score: 0,
      failures: ['no skin: the asset has no joints or vertex weights, so it is not rigged'],
      warnings: [],
    };
  }
  if (facts.jointCount === 0) failures.push('the skin declares no joints');
  if (facts.referencedJoints === 0) {
    failures.push('no joint is referenced by any weighted vertex — the skeleton drives nothing');
  }
  if (facts.zeroWeightVertices > 0) {
    failures.push(
      `${facts.zeroWeightVertices} of ${facts.vertexCount} vertices carry no weight — they cannot follow the skeleton`,
    );
  }
  const tolerance = weightSumTolerance(facts);
  if (Math.abs(facts.weightSumMin - 1) > tolerance || Math.abs(facts.weightSumMax - 1) > tolerance) {
    failures.push(
      `weights are not normalized (sums ${facts.weightSumMin.toFixed(4)}–${facts.weightSumMax.toFixed(4)}, expected 1) — vertices will scale as the skeleton moves`,
    );
  }
  if (facts.negativeWeights > 0) failures.push(`${facts.negativeWeights} negative weight(s)`);
  if (facts.nonFiniteWeights > 0) failures.push(`${facts.nonFiniteWeights} non-finite weight(s)`);
  if ((facts.outOfRangeJointRefs ?? 0) > 0) {
    failures.push(`${facts.outOfRangeJointRefs} influence(s) name a joint index outside the skin — those vertices bind to a bone that does not exist`);
  }

  if ((facts.ungradedMeshes ?? 0) > 0) {
    warnings.push(
      `${facts.ungradedMeshes} mesh(es) bound to a skin other than the first were not graded — ` +
        'this verdict covers the first skin only',
    );
  }

  if ((facts.looseMeshes ?? 0) > 0) {
    warnings.push(`${facts.looseMeshes} mesh(es) in the file follow no bone: they carry no weights and hang from no joint, so they stay behind when the character moves`);
  }

  const orphans = facts.jointCount - facts.referencedJoints;
  if (orphans > 0) warnings.push(`${orphans} orphan joint(s): declared but deforming no vertex`);
  if (!facts.hasInverseBindMatrices) {
    warnings.push('no inverse bind matrices — viewers must assume identity binds, which often mangles the rest pose');
  }
  if (facts.jointCount > 0 && facts.jointCount <= THIN_SKELETON_JOINTS) {
    warnings.push(`only ${facts.jointCount} joint(s) — likely a degenerate prediction rather than a usable skeleton`);
  }

  // ── Bone names ────────────────────────────────────────────────────────────────
  // Warn on an unmappable skeleton whether or not an expectation was supplied: it is a
  // real, consequential defect on its own (nothing can be retargeted onto it), and it is
  // the state of every rig SkinTokens produces.
  if (facts.jointNames && classifyNaming(facts.jointNames) === 'anonymous') {
    warnings.push(
      `joints carry positional names only (e.g. "${facts.jointNames[0]}") — no bone can be ` +
        'identified, so this rig cannot be retargeted (the IK Retargeter and every clip ' +
        'library match bones by NAME) and its anatomy cannot be checked',
    );
  }

  if (expect) {
    if (!facts.jointNames) {
      failures.push(
        `a ${expect.morphology} anatomy was required but no joint names were captured for this ` +
          'rig, so the requirement could not be checked — re-read the GLB with a parser that ' +
          'records joint names rather than accepting an unverified pass',
      );
    } else {
      const groups = checkBoneGroups(facts.jointNames, expect);
      if (!groups.verifiable) {
        failures.push(
          `a ${expect.morphology} anatomy was required but cannot be verified: ${groups.reasons.join(' ')}`,
        );
      } else {
        for (const reason of groups.reasons) failures.push(reason);
      }
    }

    // ── Facial channel ──────────────────────────────────────────────────────────
    // Same doctrine as the names above: `undefined` is "not read", which cannot pass.
    if (expect.facialDeformation) {
      if (facts.morphTargetCount === undefined) {
        failures.push(
          'facial deformation was required but no morph-target count was captured for this ' +
            'mesh, so the requirement could not be checked — re-read the GLB with a parser ' +
            'that records morph targets rather than accepting an unverified pass',
        );
      } else if (facts.morphTargetCount === 0) {
        failures.push(
          'facial deformation was required but the mesh declares 0 morph targets — no ' +
            'skeleton can blink, speak or change expression, so this character cannot ' +
            'deliver a facial performance no matter how clean its skin weights are',
        );
      }
    }

    // ── Target binding ──────────────────────────────────────────────────────────
    // An unbound required chain endpoint is a hard failure: that limb will not animate
    // on the target. Unknown and unverifiable targets fail too — never an unread pass.
    if (expect.target !== undefined) {
      const preset = getRigPreset(expect.target);
      if (!preset) {
        failures.push(
          `unknown target skeleton "${expect.target}" — no rig preset carries that id, so the ` +
            'rig could not be bound to it',
        );
      } else {
        binding = bindRigToPreset(facts.jointNames, preset);
        if (binding.status === 'partial') {
          const unbound = new Set(binding.unboundRequired);
          for (const chain of preset.ikChains) {
            const missing = [chain.startBone, chain.endBone].filter((b) => unbound.has(b));
            if (missing.length === 0) continue;
            failures.push(
              `chain ${chain.name} cannot bind to ${preset.id}: ${missing.join(', ')} has no bone ` +
                `in this rig (${binding.source} mapping) — that limb will not retarget`,
            );
          }
        } else if (binding.status === 'unverifiable') {
          failures.push(`the binding to ${preset.id} could not be checked: ${binding.reason}`);
        } else if (binding.status === 'not-applicable') {
          warnings.push(binding.reason);
        }
      }
    }
  }

  const score = failures.length > 0 ? 0 : Math.max(0, 100 - warnings.length * 10);
  return { pass: failures.length === 0, score, failures, warnings, ...(binding ? { binding } : {}) };
}

/**
 * Read a GLB from disk and gate it. `ok:false` means unreadable, NOT "failed the gate".
 *
 * Pass `expect` to additionally require an anatomy (see {@link scoreRig}).
 */
export function gateRig(
  path: string,
  expect?: RigExpectation,
  read: (p: string) => Buffer = readFileSync,
): RigGateResult {
  let buffer: Buffer;
  try {
    buffer = read(path);
  } catch (e) {
    return { ok: false, error: `could not read ${path}: ${e instanceof Error ? e.message : String(e)}` };
  }
  try {
    const facts = parseGlbRig(buffer);
    return { ok: true, facts, verdict: scoreRig(facts, expect) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
