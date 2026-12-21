/** Server-only: the `asset` pages, a picture or model of the game's inventory (props, vehicles, HUD, effects, store art, poses). */
import type { L2Family } from './family';

export const assetFamily: L2Family = {
  kinds: ['asset'],
  index: () => [],
  page: () => null,
};
