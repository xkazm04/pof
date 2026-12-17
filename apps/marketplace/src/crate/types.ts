/* The frame description the scenes build and the stage draws: plain numbers, as in the prototype. */

/** A 4x4 matrix, column major. */
export type Mat = number[];

export interface Cam {
  eye: number[];
  at: number[];
  fov: number;
  sx: number;
  sy: number;
  roll?: number;
}

/** One cut-out (or a board lying flat). Every field but img/x/z/h is optional, as in the prototype. */
export interface Sprite {
  img: string;
  x: number;
  y?: number;
  z: number;
  h: number;
  yaw?: number;
  fold?: number;
  sx?: number;
  sy?: number;
  roll?: number;
  pivot?: number;
  board?: number;
  tilt?: number;
  alpha?: number;
  ink?: number;
  shade?: number;
  haze?: number;
  tint?: number[];
  shadow?: number;
  sy0?: number;
  edge?: number;
  deep?: number;
  bias?: number;
  over?: number;
}

/** Optional sprite fields, for the helpers that take overrides. */
export type SpriteOpts = Partial<Sprite>;

export interface Fold {
  front: number;
  back: number;
  left: number;
  right: number;
  lidL: number;
  lidR: number;
}

export interface CrateState {
  on: boolean;
  y0?: number;
  lift?: number;
  fold?: Fold;
  shadow?: number;
  m?: Mat;
}

export interface Room {
  draw: number;
  st: number;
  hot: number;
  wait: number;
}

export interface Cable {
  pts: number[][];
  w: number;
  y: number;
  mesh?: WebGLVertexArrayObject;
  n?: number;
  total?: number;
  path?: number[][];
  len?: number;
  live?: number;
}

export interface Bg {
  uA: number;
  uB: number;
  uW: number;
  c: number[];
  o: number;
  uT: number;
  uBurst: number;
  uGrid: number;
  uRay: number;
}

export interface Frame {
  cam: Cam;
  px: number;
  sprites: Sprite[];
  rooms: Record<string, Room>;
  crate: CrateState;
  cables: Cable[];
  bg: Bg;
}
