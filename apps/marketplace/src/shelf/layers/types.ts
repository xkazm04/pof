// The window stack of a shelf page (prototype core.js `sceneStack`, `layerTitles`).

export type LayerKey = 'game' | 'cert' | 'real' | 'zoom' | 'play' | 'dob';

export interface Scene {
  readonly key: LayerKey;
  /** A game id (`g003`), or a concept-art index for `real` and its `zoom`. */
  readonly arg: string;
  /** Scroll position to restore when the window returns to this scene. */
  readonly y?: number;
}

export const LAYER_TITLES: Readonly<Record<LayerKey, string>> = {
  game: 'Game details',
  cert: 'Certificate',
  real: 'Studio visit',
  zoom: 'Artwork',
  play: 'Play sample',
  dob: 'Age check',
};

/** What a scene can ask of the window stack. */
export interface LayerActions {
  open(key: LayerKey, arg: string, origin?: Element | null): void;
  back(): void;
  /** In the studio visit: show concept frame `i`. */
  frame(i: number): void;
  /** Stage C: close and filter the shelf by a tag. */
  tag(tag: string): void;
}
