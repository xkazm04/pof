/** The browser contract. Only the harness owns elapsed time during a test. */
import type { Vec3 } from '@pof-std/engine-motion';
import type { XZ } from './liveGround.ts';

export type Body = 'A' | 'B';
export interface Start {
  body: Body;
  position: Vec3;
  facing: XZ;
  speed: number;
}
export interface Setup {
  actors: Start[];
  camera: { mode: 'gameplay' | 'side' | 'none'; follow: number };
}
export interface Input {
  stick: XZ;
  roll: boolean;
  hit: { from: XZ } | null;
}

export const REGIONS = [
  'other', 'head', 'heelL', 'heelR', 'toeL', 'toeR', 'palmL', 'palmR', 'fingersL', 'fingersR',
  'shoulderL', 'shoulderR', 'back', 'hipL', 'hipR', 'kneeL', 'kneeR', 'elbowL', 'elbowR',
] as const;
export type Region = typeof REGIONS[number];

export interface Manifest {
  skinCount: number;
  vertices: {
    bind: number[];
    joints: number[];
    weights: number[];
    region: number[];
  };
  regions: string[];
  triangles: { lod0: number; lod1: number; lod2: number };
  materials: number;
  textures: { w: number; h: number }[];
}

export interface ActorFrame {
  palette: number[];
  collider: { center: Vec3; radius: number; height: number };
  state: string;
  lod: string;
}

export interface PoofTest {
  ready: Promise<void>;
  info(): { runtime: string; renderer: 'webgl2'; bodies: ['A', 'B']; fixedHz: 60 };
  manifest(body: Body): Promise<Manifest>;
  reset(setup: Setup): Promise<void>;
  tick(inputs: Input[], options?: { record?: boolean }): Promise<{ tick: number; actors: ActorFrame[] }>;
}
