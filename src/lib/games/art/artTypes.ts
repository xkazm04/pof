/**
 * Art rounds — the wire shape of the Cockpit's "Art" room (client-safe: no fs). Spark game-cockpit, 2026-12-13.
 *
 * A round is a sub-folder of the game's art root (gtai: `games/gtai/art-direction/<round>/`) holding images
 * (directly or under `img/`) and, once judged, `verdicts.json`: `[{ id, round, track, image, verdict, comment }]`
 * (the shape the owner's earlier HTML pages wrote; unknown fields are preserved on write).
 *
 * Absent-value convention: OMIT a key for "not there" (`verdict`, `comment`, `title`, `track`).
 */
export const ART_VERDICTS = ['keep', 'drop'] as const;
export type ArtVerdict = (typeof ART_VERDICTS)[number];
export const ART_COMMENT_MAX = 2000;

export interface ArtImage {
  /** `<round>__<image base name without extension>` — the id verdicts.json uses. */
  id: string;
  /** Image base name without extension. */
  image: string;
  /** Served by `/api/games/[gameId]/art/media?round=&image=`. */
  url: string;
  track?: string;
  verdict?: ArtVerdict;
  comment?: string;
}

export interface ArtRoundSummary {
  round: string;
  /** First heading of the round's README.md / TARGETS.md, when there is one. */
  title?: string;
  images: number;
  /** Images with keep or drop. Omitted when the round's verdicts.json can not be read: unknown, not 0. */
  judged?: number;
  /** ISO mtime of the newest image. */
  at: string;
}

export interface ArtBoard {
  gameId: string;
  readAt: string;
  configured: boolean;
  reason?: string;
  /** Newest first. */
  rounds: ArtRoundSummary[];
  problems: string[];
}

export interface ArtRound {
  gameId: string;
  round: string;
  readAt: string;
  title?: string;
  images: ArtImage[];
  problems: string[];
}

/** `POST /api/games/[gameId]/art` body: one round, the whole batch. */
export interface ArtVerdictsSubmit {
  round: string;
  verdicts: { id: string; verdict: ArtVerdict; comment?: string }[];
}
