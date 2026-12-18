// Where the showcase media is served (written by scripts/import-showcase.mjs). No JSON here: the client
// island imports this.

const BASE = '/art/showcase';

export const showcaseMedia = {
  /** Game-case cover, 2:3: full (800 w) and small (400 w). */
  cover: (id: string) => `${BASE}/covers/${id}.webp`,
  coverSet: (id: string) => `${BASE}/covers/${id}-s.webp 400w, ${BASE}/covers/${id}.webp 800w`,
  /** A gameplay frame, 16:9 (1280 w): the clip's poster. */
  frame: (id: string) => `${BASE}/frames/${id}.webp`,
  /** The approved concept picture the agent started from, 16:9 (640 w). */
  concept: (id: string) => `${BASE}/concepts/${id}.webp`,
  clip: (id: string) => `${BASE}/clips/${id}.mp4`,
  /** The playable build (git-ignored; present only where the import copied it). */
  play: (id: string) => `/play/${id}/index.html`,
} as const;

export const COVER_SIZE = { w: 800, h: 1200 } as const;
export const FRAME_SIZE = { w: 1280, h: 720 } as const;
export const CONCEPT_SIZE = { w: 640, h: 360 } as const;
