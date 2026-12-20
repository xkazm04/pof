/**
 * The runtime's lighting state (phase 3 Task 9, rulings 1 to 3). The caller sets a look and, if it wants, overrides of
 * the light; everything it leaves unset comes from the look (`LOOKS[look]` of `@pof-std/engine-materials`: sun and sky
 * radiance, ground, fog and exposure) and the sun's direction from the bake (`BAKED_SUN_DIRECTION`), so a shadow the map
 * casts agrees with the one baked into the light maps. The runtime turns the state into every frame's lighting block,
 * with the look's id and its hash, and plans the shadow map unless the caller turns shadows off.
 */
import { LOOKS, LOOK_IDS, lookHash, type LookId, type Vec3 } from '@pof-std/engine-materials';
import type { FrameLighting } from '@pof-std/engine-render3d';
import { BAKED_SUN_DIRECTION } from '@pof-std/engine-world';
import { checkShadowOptions, DEFAULT_SHADOW_OPTIONS, type ShadowOptions } from './shadowPlanner.ts';

export interface LightingState {
  look: LookId;
  /** Toward the sun; made a unit vector. Default: the bake's sun. */
  sunDirection?: Vec3;
  sunRadiance?: Vec3;
  skyZenith?: Vec3;
  skyHorizon?: Vec3;
  ground?: Vec3;
  fogDensity?: number;
  fogHeightFalloff?: number;
  exposure?: number;
  /** Default true: every lit frame carries a shadow block. */
  shadows?: boolean;
  /** Overrides of `DEFAULT_SHADOW_OPTIONS`. */
  shadow?: Partial<ShadowOptions>;
}

/** A lighting state with every default filled in: what the runtime keeps between frames. */
export interface ResolvedLighting {
  block: FrameLighting;
  shadows: boolean;
  shadow: ShadowOptions;
}

const finiteVec = (name: string, v: readonly number[]): Vec3 => {
  if (v.length !== 3 || !v.every(Number.isFinite)) throw new RangeError(`lighting ${name} must be three finite numbers, not ${JSON.stringify(v)}`);
  return [v[0], v[1], v[2]];
};
const finite = (name: string, v: number): number => {
  if (!Number.isFinite(v)) throw new RangeError(`lighting ${name} must be a finite number, not ${String(v)}`);
  return v;
};

/** The frame's lighting block for a state. Throws for a look this build does not have, or a value that is not finite. */
export function frameLighting(s: LightingState): FrameLighting {
  if (!(LOOK_IDS as readonly string[]).includes(s.look)) throw new RangeError(`look '${String(s.look)}' is not a look of this build (it has ${LOOK_IDS.join(', ')})`);
  const p = LOOKS[s.look].params;
  // The bake's sun is a unit vector already; only an override is normalised.
  let sunDirection: Vec3 = [...BAKED_SUN_DIRECTION];
  if (s.sunDirection !== undefined) {
    const v = finiteVec('sunDirection', s.sunDirection);
    const length = Math.hypot(v[0], v[1], v[2]);
    if (!(length > 1e-9)) throw new RangeError('lighting sunDirection must have a length: it points toward the sun');
    sunDirection = [v[0] / length, v[1] / length, v[2] / length];
  }
  return {
    look: s.look, lookHash: lookHash(LOOKS[s.look]), sunDirection,
    sunRadiance: finiteVec('sunRadiance', s.sunRadiance ?? p.sunRadiance), skyZenith: finiteVec('skyZenith', s.skyZenith ?? p.skyZenith),
    skyHorizon: finiteVec('skyHorizon', s.skyHorizon ?? p.skyHorizon), ground: finiteVec('ground', s.ground ?? p.ground),
    fogDensity: finite('fogDensity', s.fogDensity ?? p.fogDensity), fogHeightFalloff: finite('fogHeightFalloff', s.fogHeightFalloff ?? p.fogHeightFalloff),
    exposure: finite('exposure', s.exposure ?? p.exposure),
  };
}

/** The state with every default filled in; throws as `frameLighting` does, and for a shadow option `checkShadowOptions` refuses. */
export function resolveLighting(s: LightingState): ResolvedLighting {
  return { block: frameLighting(s), shadows: s.shadows !== false, shadow: checkShadowOptions({ ...DEFAULT_SHADOW_OPTIONS, ...s.shadow }) };
}

/** A copy of a lighting block whose vectors the caller may keep or change. */
export function copyLighting(l: FrameLighting): FrameLighting {
  return { ...l, sunDirection: [...l.sunDirection], sunRadiance: [...l.sunRadiance], skyZenith: [...l.skyZenith], skyHorizon: [...l.skyHorizon], ground: [...l.ground] };
}
