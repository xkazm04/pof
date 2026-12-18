export type {
  AssetId,
  BlendMode,
  Material,
  FrameRect,
  SpriteFields,
  SpriteNode,
  PointLightFields,
  AmbientLightFields,
  RimLightFields,
  LightFields,
  LightNode,
  SortMode,
  LayerFields,
  LayerNode,
  SceneNode,
  Camera,
  EffectKind,
  EffectSpec,
  ActiveEffect,
  Scene,
  SpritePatch,
  LightPatch,
  LayerPatch,
  SceneCommand,
  CommandIssue,
  ApplyResult,
  TableDiff,
  SceneDiff,
} from './scene.ts';
export { createScene, applyCommands, diffScenes, isEmptyDiff, assetIdsOf } from './scene.ts';

export type { LayerDrawList } from './sort.ts';
export { orderedLayers, compareSprites, sortLayerSprites, drawOrder, drawSequence } from './sort.ts';

export type { TierOptions, TierState, TierTransition, WindowVerdict, StopReason } from './tier.ts';
export { TIER_RANK, DEFAULT_TIER_OPTIONS, lowerTier, createTierController, feedFrame, feedFrames, rearm, setReducedMotion } from './tier.ts';

export type { LightingBudget, Rgb, Viewport, LayerTransform, ScreenPointLight, FrameView, FrameViewOptions } from './view.ts';
export { MAX_POINT_LIGHTS, LIGHTING_BUDGET, rgbOf, colorOf, frameView, attenuation, lambert, flatLightAt } from './view.ts';

export type {
  ImageLike,
  AssetSource,
  RenderCanvas,
  RendererInitOptions,
  LightingMode,
  RenderStats,
  SubmitResult,
  Renderer,
} from './renderer.ts';
