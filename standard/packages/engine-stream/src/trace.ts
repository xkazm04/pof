/**
 * The runtime trace: what the stream runtime believes is live in the executor after a tick. It is the
 * runtime's own account, read by an independent checker (`engine-trial`'s coverage verifier) that
 * derives from the catalog what must be drawn and compares. Types only, so the checker can import them
 * without importing any of the runtime's logic.
 */

/** The four terrain levels, from the whole-world root down to one cell's detail. */
export type TerrainLevel = 'root' | 'shard' | 'cell-coarse' | 'cell-detail';

/** One live instance in the executor's world. */
export type InstanceRecord =
  | {
      handle: number;
      entity: number;
      kind: 'terrain';
      level: TerrainLevel;
      /** Shard coordinates for `root` and `shard`, cell coordinates for the cell levels. */
      x: number;
      z: number;
      mesh: number;
      part: number;
      material: number;
    }
  | {
      handle: number;
      entity: number;
      kind: 'placement';
      cellX: number;
      cellZ: number;
      /** 0-based material slot of the mesh this instance draws. */
      slot: number;
      /** The mesh's slot count. */
      slots: number;
      /** The mesh's LOD count. */
      lods: number;
      meshSha: string;
      mesh: number;
      part: number;
      material: number;
    }
  | {
      handle: number;
      entity: number;
      /**
       * A placement of the catalog's root layer (a revision 2 world's river fallback): drawn whenever the root is
       * resident, at its entry's lod, whatever state the shards are in.
       */
      kind: 'root-placement';
      /** 0-based material slot of the mesh this instance draws. */
      slot: number;
      /** The mesh's slot count. */
      slots: number;
      /** The mesh's LOD count. */
      lods: number;
      meshSha: string;
      mesh: number;
      part: number;
      material: number;
    };

/** One live resource in the executor's resource maps. A material lists the texture ids it names (0: none). */
export interface ResourceRecord {
  id: number;
  kind: 'mesh' | 'texture' | 'material';
  sha256?: string;
  baseLevel?: number;
  textures?: number[];
}

/** One entry of the shadow caster list: the row, the LOD and the part the shadow pass draws (0xffff: the row's own). */
export interface ShadowCasterRecord {
  handle: number;
  lod: number;
  part: number;
}

/** What the runtime decided about light for the frames of this step. */
export interface LightingRecord {
  /** The frames' look and `lookHash` of its definition. */
  look: string;
  lookHash: number;
  /**
   * The shadow map `frame()` sends for this step's camera; omitted when shadows are off or there is no camera. `near`
   * and `far` are the light's planes in metres along the sun, `centre` the snapped centre on the ground, `ground` the
   * height it was centred at.
   */
  shadow?: { near: number; far: number; centre: [number, number, number]; ground: number; casters: ShadowCasterRecord[] };
}

/** Everything live in the executor's world and resource maps after a tick, as the runtime believes it. */
export interface RuntimeTrace {
  revision: number;
  cameraCell: { x: number; z: number };
  /** True when the runtime has nothing left to load for this camera, so levels must match the radii. */
  settled: boolean;
  instances: InstanceRecord[];
  resources: ResourceRecord[];
  /** Present while the runtime has a lighting state (`setLighting`): unlit runtimes trace as before. */
  lighting?: LightingRecord;
}
