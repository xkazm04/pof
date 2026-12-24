/**
 * Old art rounds — the wire shape of `/art` (client-safe: no fs). Pictures are judged in the Hall; this page only looks.
 *
 * A round is a sub-folder of the game's art root (gtai: `games/gtai/art-direction/<round>/`) holding images
 * (directly or under `img/`) and, if it was judged, `verdicts.json`: `[{ id, round, track, image, verdict, comment }]`.
 *
 * Absent-value convention: OMIT a key for "not there" (`verdict`, `comment`, `title`, `track`, `date`).
 */
export interface ArtImage {
  /** The recorded entry's id, else `<round>__<image base name without extension>`. */
  id: string;
  /** Image base name without extension. */
  image: string;
  /** Served by `/api/games/[gameId]/art/media?round=&image=`. */
  url: string;
  track?: string;
  /** The word the file holds: `keep`, `drop`, the older `iterate`, or whatever else was written. */
  verdict?: string;
  comment?: string;
}

export interface ArtRoundSummary {
  round: string;
  /** First heading of the round's README.md / TARGETS.md, when there is one. */
  title?: string;
  /** `YYYY-MM-DD`, only when the folder name carries one. */
  date?: string;
  images: number;
}

export interface ArtBoard {
  gameId: string;
  configured: boolean;
  reason?: string;
  /** Dated names first (newest day first), then the others by their newest picture. */
  rounds: ArtRoundSummary[];
  problems: string[];
}

export interface ArtRound {
  gameId: string;
  round: string;
  title?: string;
  images: ArtImage[];
  /** Recorded answers about pictures that are not in the folder. Omitted when verdicts.json can not be read. */
  unmatched?: number;
  problems: string[];
}
