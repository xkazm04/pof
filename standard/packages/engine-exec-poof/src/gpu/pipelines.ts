/**
 * The WebGPU backend's render pipelines, one per variant (`variants.ts`): the four unlit, opaque pipelines are built
 * with `createRenderPipelineAsync` at init, as before the executor drew lit; every other one (a masked unlit variant, a
 * look's variant, a look's sky) is built with `createRenderPipeline` the first time a frame draws with it, because
 * `render` is synchronous and must draw that frame. Each pipeline is counted once when it is created (`built`, the
 * `pipelines` of `stats()`) and kept for the executor's life; the device's destruction releases them.
 *
 * Bind groups: group 0 the frame (the unlit frame uniform; for a lit surface and the sky the lit frame block with the
 * shadow map beside it; for the shadow pass the lit frame block alone), group 1 the material (an empty group for an
 * opaque caster), group 2 a pms1 or skin1 mesh's decode, group 3 a skin1 pipeline's palettes (`skin.ts`). The sky's
 * pipeline has group 0 only. A skin1 pipeline also reads vertex buffer 2, the instances' palette bases.
 */
import type { LookId } from '@pof-std/engine-materials';
import type { MeshLayout } from '@pof-std/engine-render3d';
import { PMS1_LAYOUT_OFFSETS } from '@pof-std/engine-render3d';
import { INSTANCE_BYTES, INSTANCE_OFFSETS } from '../drawGroups.ts';
import { INIT_VARIANTS, shadowKey, skyKey, variantKey, type DrawPass, type Variant } from '../lit/variants.ts';
import { LIT_LOC, litModuleWgsl, skyModuleWgsl } from './litShaders.ts';
import { waterModuleWgsl } from './waterShaders.ts';
import { LOC, SKIN1_WGSL, WGSL } from './shaders.ts';
import { SHADOW_FORMAT, shadowModuleWgsl } from './shadowPass.ts';
import { PALETTE_BASE_BUFFER, SKIN_VERTEX_ATTRIBUTES } from './skin.ts';
import { COLOR_FORMAT, DEPTH_FORMAT, ID_FORMAT } from './targets.ts';

/** The bind group layouts and the pipeline layouts every pipeline is built against. */
export interface GpuLayouts {
  /** A frame uniform alone: the unlit frame, and the lit frame block as the shadow pass reads it. */
  frame: GPUBindGroupLayout;
  /** The lit frame block and the shadow map the lit modules read. */
  litFrame: GPUBindGroupLayout;
  material: GPUBindGroupLayout;
  mesh: GPUBindGroupLayout;
  /** No binding: group 1 of an opaque caster's pipeline, which reads no material. */
  empty: GPUBindGroupLayout;
  /** A skin1 pipeline's palettes: one read-only storage buffer, read by the vertex stage. */
  palette: GPUBindGroupLayout;
  /** Unlit surfaces, and masked casters: [frame, material, (mesh), (palette on skin1)]. */
  pipelines: Record<MeshLayout, GPUPipelineLayout>;
  /** Lit surfaces: [litFrame, material, (mesh), (palette on skin1)]. */
  lit: Record<MeshLayout, GPUPipelineLayout>;
  /** Opaque casters: [frame, empty, mesh] on pms1, [frame, empty, mesh, palette] on skin1, [frame] on terrain. */
  shadowOpaque: Record<MeshLayout, GPUPipelineLayout>;
  sky: GPUPipelineLayout;
}

export interface GpuPipelines {
  /** Builds the variants of `INIT_VARIANTS`, asynchronously. */
  warm(): Promise<void>;
  /** The pipeline of a variant, built now when no frame has used it yet. */
  get(v: Variant): GPURenderPipeline;
  /** The sky of a look for a pass, built now when no frame has used it yet. */
  sky(look: LookId, pass: DrawPass): GPURenderPipeline;
  /** The shadow pass's pipeline of a layout and coverage, built now when no frame has used it yet. */
  shadow(layout: MeshLayout, masked: boolean): GPURenderPipeline;
  /** Pipelines built so far. */
  built(): number;
}

/**
 * The vertex buffers of a surface pipeline: the mesh's own (its layout's attributes; a lit `pms1` pipeline also reads
 * the vertex normal and tangent, signed normalised bytes) and the per-instance buffer (`INSTANCE_OFFSETS`). A `skin1`
 * mesh is `pms1`'s attributes at its own stride with the joints and weights beside them, and its pipeline reads a third
 * buffer, one palette base per instance.
 */
function vertexBuffers(layout: MeshLayout, lit: boolean): GPUVertexBufferLayout[] {
  const skin = layout === 'skin1';
  const mesh: GPUVertexBufferLayout = layout !== 'terrain'
    ? {
      arrayStride: skin ? 32 : 24, stepMode: 'vertex',
      attributes: [
        { shaderLocation: LOC.position, offset: PMS1_LAYOUT_OFFSETS.position, format: 'unorm16x4' },
        { shaderLocation: LOC.uv, offset: PMS1_LAYOUT_OFFSETS.uv0, format: 'unorm16x2' },
        { shaderLocation: LOC.tint, offset: PMS1_LAYOUT_OFFSETS.color0, format: 'unorm8x4' },
        ...(lit
          ? [
            { shaderLocation: LIT_LOC.normal, offset: PMS1_LAYOUT_OFFSETS.normal, format: 'snorm8x4' as const },
            { shaderLocation: LIT_LOC.tangent, offset: PMS1_LAYOUT_OFFSETS.tangent, format: 'snorm8x4' as const },
          ]
          : []),
        ...(skin ? SKIN_VERTEX_ATTRIBUTES : []),
      ],
    }
    : {
      arrayStride: 20, stepMode: 'vertex',
      attributes: [{ shaderLocation: LOC.position, offset: 0, format: 'float32x3' }, { shaderLocation: LOC.uv, offset: 12, format: 'float32x2' }],
    };
  return [
    mesh,
    {
      arrayStride: INSTANCE_BYTES, stepMode: 'instance',
      attributes: [
        ...[0, 1, 2, 3].map((c) => ({ shaderLocation: LOC.model + c, offset: INSTANCE_OFFSETS.model + c * 16, format: 'float32x4' as const })),
        { shaderLocation: LOC.entity, offset: INSTANCE_OFFSETS.entity, format: 'uint32' },
        { shaderLocation: LOC.color, offset: INSTANCE_OFFSETS.factor, format: 'unorm8x4' },
        { shaderLocation: LOC.rowTint, offset: INSTANCE_OFFSETS.tint, format: 'float32x3' },
        { shaderLocation: LOC.rowLight, offset: INSTANCE_OFFSETS.light, format: 'unorm8x4' },
      ],
    },
    ...(skin ? [PALETTE_BASE_BUFFER] : []),
  ];
}

/** The colour targets of a pass: the canvas's format to present, the colour and the entity id to capture. */
const targetsOf = (pass: DrawPass, present: GPUTextureFormat): GPUColorTargetState[] =>
  pass === 'present' ? [{ format: present }] : [{ format: COLOR_FORMAT }, { format: ID_FORMAT }];

/** The unlit module's fragment entry of a pass and coverage. */
const UNLIT_ENTRY: Record<DrawPass, Record<'opaque' | 'masked', string>> = {
  capture: { opaque: 'fs', masked: 'fs_masked' },
  present: { opaque: 'fs_present', masked: 'fs_present_masked' },
};

export function createLayouts(dev: GPUDevice, stages: { vertex: number; fragment: number }): GpuLayouts {
  const both = stages.vertex | stages.fragment;
  const frame = dev.createBindGroupLayout({ label: 'poof frame', entries: [{ binding: 0, visibility: both, buffer: { type: 'uniform' } }] });
  const material = dev.createBindGroupLayout({
    label: 'poof material',
    entries: [
      { binding: 0, visibility: stages.fragment, sampler: { type: 'filtering' } },
      ...[1, 2, 3, 4, 5].map((binding) => ({ binding, visibility: stages.fragment, texture: { sampleType: 'float' as const, viewDimension: '2d' as const } })),
      { binding: 6, visibility: both, buffer: { type: 'uniform' } },
    ],
  });
  const mesh = dev.createBindGroupLayout({ label: 'poof decode', entries: [{ binding: 0, visibility: stages.vertex, buffer: { type: 'uniform' } }] });
  const litFrame = dev.createBindGroupLayout({
    label: 'poof lit frame',
    entries: [
      { binding: 0, visibility: both, buffer: { type: 'uniform' } },
      { binding: 1, visibility: stages.fragment, texture: { sampleType: 'depth', viewDimension: '2d' } },
    ],
  });
  const empty = dev.createBindGroupLayout({ label: 'poof empty', entries: [] });
  const palette = dev.createBindGroupLayout({ label: 'poof palettes', entries: [{ binding: 0, visibility: stages.vertex, buffer: { type: 'read-only-storage' } }] });
  return {
    frame, litFrame, material, mesh, empty, palette,
    pipelines: {
      pms1: dev.createPipelineLayout({ label: 'poof pms1', bindGroupLayouts: [frame, material, mesh] }),
      terrain: dev.createPipelineLayout({ label: 'poof terrain', bindGroupLayouts: [frame, material] }),
      skin1: dev.createPipelineLayout({ label: 'poof skin1', bindGroupLayouts: [frame, material, mesh, palette] }),
    },
    lit: {
      pms1: dev.createPipelineLayout({ label: 'poof lit pms1', bindGroupLayouts: [litFrame, material, mesh] }),
      terrain: dev.createPipelineLayout({ label: 'poof lit terrain', bindGroupLayouts: [litFrame, material] }),
      skin1: dev.createPipelineLayout({ label: 'poof lit skin1', bindGroupLayouts: [litFrame, material, mesh, palette] }),
    },
    shadowOpaque: {
      pms1: dev.createPipelineLayout({ label: 'poof shadow pms1', bindGroupLayouts: [frame, empty, mesh] }),
      terrain: dev.createPipelineLayout({ label: 'poof shadow terrain', bindGroupLayouts: [frame] }),
      skin1: dev.createPipelineLayout({ label: 'poof shadow skin1', bindGroupLayouts: [frame, empty, mesh, palette] }),
    },
    sky: dev.createPipelineLayout({ label: 'poof sky', bindGroupLayouts: [litFrame] }),
  };
}

/** `presentSamples`: the sample count of every `present` pipeline (1, or 4 with the multisampling experiment); captures and the shadow pass use 1. */
export function createGpuPipelines(dev: GPUDevice, layouts: GpuLayouts, present: GPUTextureFormat, race: <T>(p: Promise<T>) => Promise<T>, presentSamples: 1 | 4 = 1, doubleSidedSkin = false): GpuPipelines {
  const pipelines = new Map<string, GPURenderPipeline>();
  let count = 0;
  let unlit: GPUShaderModule | undefined;
  const unlitModule = (): GPUShaderModule => (unlit ??= dev.createShaderModule({ label: 'poof wgsl', code: WGSL }));
  /** The unlit module of skin1 (`SKIN1_WGSL`), made by the first frame that draws a skinned row unlit. */
  let unlitSkin: GPUShaderModule | undefined;
  const unlitSkinModule = (): GPUShaderModule => (unlitSkin ??= dev.createShaderModule({ label: 'poof wgsl skin1', code: SKIN1_WGSL }));

  /** The descriptor of a surface variant. */
  function descriptor(v: Variant): GPURenderPipelineDescriptor {
    const lit = v.shading !== 'unlit';
    const masked = v.coverage === 'masked';
    const skin = v.layout === 'skin1';
    const litCode = (): string => (v.water
      ? waterModuleWgsl({ look: v.shading as LookId, pass: v.pass, ...(skin ? { layout: 'skin1' as const } : {}) })
      : litModuleWgsl({ look: v.shading as LookId, layout: v.layout, masked, pass: v.pass, doubleSided: skin && doubleSidedSkin }));
    const module = lit ? dev.createShaderModule({ label: `poof ${variantKey(v)}`, code: litCode() }) : skin ? unlitSkinModule() : unlitModule();
    return {
      label: `poof ${variantKey(v)}`,
      layout: lit ? layouts.lit[v.layout] : layouts.pipelines[v.layout],
      vertex: { module, entryPoint: lit ? 'vs' : `vs_${v.layout}`, buffers: vertexBuffers(v.layout, lit) },
      fragment: { module, entryPoint: lit ? 'fs' : UNLIT_ENTRY[v.pass][v.coverage], targets: targetsOf(v.pass, present) },
      primitive: { topology: 'triangle-list', cullMode: skin && doubleSidedSkin ? 'none' : 'back', frontFace: 'ccw' },
      depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: 'less' },
      multisample: { count: v.pass === 'present' ? presentSamples : 1 },
    };
  }

  function get(v: Variant): GPURenderPipeline {
    const key = variantKey(v);
    let p = pipelines.get(key);
    if (!p) {
      pipelines.set(key, (p = dev.createRenderPipeline(descriptor(v))));
      count++;
    }
    return p;
  }

  return {
    async warm() {
      // In the order the backend has always built them: capture then present, pms1 then terrain.
      const built = await race(Promise.all(INIT_VARIANTS.map((v) => dev.createRenderPipelineAsync(descriptor(v)))));
      built.forEach((p, i) => pipelines.set(variantKey(INIT_VARIANTS[i]), p));
      count += built.length;
    },
    get,
    sky(look, pass) {
      const key = skyKey(look, pass);
      let p = pipelines.get(key);
      if (!p) {
        const module = dev.createShaderModule({ label: `poof ${key}`, code: skyModuleWgsl(look, pass) });
        // One triangle over the viewport, before the surfaces: no culling, no depth written, the depth test always passes.
        p = dev.createRenderPipeline({
          label: `poof ${key}`, layout: layouts.sky,
          vertex: { module, entryPoint: 'vs', buffers: [] },
          fragment: { module, entryPoint: 'fs', targets: targetsOf(pass, present) },
          primitive: { topology: 'triangle-list', cullMode: 'none' },
          depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: false, depthCompare: 'always' },
          multisample: { count: pass === 'present' ? presentSamples : 1 },
        });
        pipelines.set(key, p);
        count++;
      }
      return p;
    },
    shadow(layout, masked) {
      const key = shadowKey(layout, masked ? 'masked' : 'opaque');
      let p = pipelines.get(key);
      if (!p) {
        const module = dev.createShaderModule({ label: `poof ${key}`, code: shadowModuleWgsl(layout, masked) });
        // Depth only: no colour target, no face culled, nearer wins; an opaque caster has no fragment stage at all.
        p = dev.createRenderPipeline({
          label: `poof ${key}`, layout: masked ? layouts.pipelines[layout] : layouts.shadowOpaque[layout],
          vertex: { module, entryPoint: 'vs', buffers: vertexBuffers(layout, false) },
          ...(masked ? { fragment: { module, entryPoint: 'fs', targets: [] } } : {}),
          primitive: { topology: 'triangle-list', cullMode: 'none' },
          depthStencil: { format: SHADOW_FORMAT, depthWriteEnabled: true, depthCompare: 'less' },
          multisample: { count: 1 },
        });
        pipelines.set(key, p);
        count++;
      }
      return p;
    },
    built: () => count,
  };
}
