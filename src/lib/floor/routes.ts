/**
 * The Floor Plan v2 read routes (port seam, Director): one path per read model. The server package implements them
 * (`src/app/api/games/[gameId]/floor/**`, envelope `{ success, data }`); the client reads them through
 * `src/components/floor/data/floorSource.ts`. Names here are the contract both sides build against.
 */

const g = (gameId: string): string => `/api/games/${encodeURIComponent(gameId)}`;
const seg = (s: string): string => encodeURIComponent(s);

/** How a picture is asked for: `w` = the CSS width it is drawn at (snapped to a rung), `v` = the version of its file. */
export interface MediaSize { w?: number; v?: string }

/** The widths a picture is served at (device pixels). Few rungs, so one variant serves many places. */
export const MEDIA_WIDTHS = [96, 192, 384, 768, 1536] as const;

/** The rung for a CSS width on a 2x screen, or undefined when only the full file is large enough. */
export function mediaRung(w: number | undefined): number | undefined {
  return w === undefined ? undefined : MEDIA_WIDTHS.find((r) => r >= w * 2);
}

/**
 * A picture URL that came with a model already (a Studio option, `/api/games/<id>/studio/file/...`), asked for at the
 * width it is drawn at: `src={sizedPicture(o.image, 260)}`. Any other URL is returned as it is; for a game path use
 * `source.mediaUrl(gameId, path, { w })`. Leave the size out for a loupe.
 */
export function sizedPicture(url: string, w: number): string {
  const rung = mediaRung(w);
  return rung && /^\/api\/games\/[^/]+\/studio\/file\/[^?]+\.(?:png|jpe?g|webp)$/i.test(url) ? `${url}?w=${rung}` : url;
}

export const floorRoutes = {
  /** FloorL0: game meta, groups, areas with figures and honesty state, hall figures. */
  l0: (gameId: string): string => `${g(gameId)}/floor`,
  /** FloorL1: one room's collection (facets, rows with coverage, economy items, facts/lists/cards). */
  l1: (gameId: string, room: string): string => `${g(gameId)}/floor/l1/${seg(room)}`,
  /** FloorL2: one item page of a kind (`L2_KINDS`, `model/l2.ts`). */
  l2: (gameId: string, kind: string, key: string): string => `${g(gameId)}/floor/l2/${seg(kind)}/${seg(key)}`,
  /** FloorL2Index: which L1 rows open which L2 pages, per room. */
  l2Index: (gameId: string): string => `${g(gameId)}/floor/l2`,
  /** FloorDirectory: the L2 index plus each indexed row's name and picture, and the room titles, in one read. */
  directory: (gameId: string): string => `${g(gameId)}/floor/directory`,
  /** FloorLore, or null when no agent has written lore for the game yet. */
  lore: (gameId: string): string => `${g(gameId)}/floor/lore`,
  /** FloorStory: every quest of the game on one board, or null when nobody has recorded a quest. */
  story: (gameId: string): string => `${g(gameId)}/floor/story`,
  /** FloorCombat: what a game's own test runs measured, or null when the game has none of it. */
  combat: (gameId: string): string => `${g(gameId)}/floor/combat`,
  /** A finished walk of the imported story, as leads on the board. */
  storyPlay: (gameId: string, jobId: string): string => `${g(gameId)}/floor/story/play/${encodeURIComponent(jobId)}`,
  storyFile: (gameId: string, project: string): string => `${g(gameId)}/floor/story/file?project=${encodeURIComponent(project)}`,
  /** FloorHall: decisions, studio explorations, voice casting, operations, agents. */
  hall: (gameId: string): string => `${g(gameId)}/floor/hall`,
  /** PofTheme from the game repo's pof.theme.json, or null (universal theme). */
  theme: (gameId: string): string => `${g(gameId)}/floor/theme`,
  /** A game's media file (picture, sound, video, 3D model) under the game root or Poof's per-game area; Range supported. A video with a size answers a still of it. */
  media: (gameId: string, path: string, size: MediaSize = {}): string => {
    const w = mediaRung(size.w);
    return `${g(gameId)}/files/media?path=${encodeURIComponent(path)}${w ? `&w=${w}` : ''}${size.v ? `&v=${encodeURIComponent(size.v)}` : ''}`;
  },
} as const;
