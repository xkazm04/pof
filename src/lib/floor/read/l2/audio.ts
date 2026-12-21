/** Server-only: the `audio` pages, a sound of the game (music, SFX, ambience, voice sets). */
import type { L2Family } from './family';

export const audioFamily: L2Family = {
  kinds: ['audio'],
  index: () => [],
  page: () => null,
};
