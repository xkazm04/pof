/**
 * Night pages — the wire shape of the Cockpit's "Night" room (client-safe: no fs). Spark game-cockpit, 2026-12-13.
 *
 * The game repo's runner (`tools/night/page.mjs`) writes the owner's morning page as data:
 * `<nightRoot>/<pageDir>/lanes.json` (`schema: 'gtai.night-page/1'`: night, title, lede, how_to_play[],
 * shared_calls[], lanes[{ id, name, commits, verdict, got[], weak[], calls: [question, recommendation][],
 * media: [{ id, type: 'img'|'video'|'text', src, caption }] }]) plus encoded copies in `<pageDir>/v/<media id>.<ext>`.
 * That file belongs to the runner: PoF reads it and never writes it.
 *
 * The owner's answers go BESIDE it, in `<pageDir>/verdicts.json` (`NightVerdictsFile`), which the director session
 * (`tools/night/merge.mjs`) reads in place of the old claude.ai page + copy-verdict button.
 *
 * Absent-value convention (stated once): OMIT a key for "not there" (`title`, `lede`, `note`, `verdicts`,
 * `caption`, `commits`); `null` is not used.
 */
import type { DecisionMedia } from '@/lib/games/decisions/decisionTypes';

export const NIGHT_PAGE_SCHEMA = 'gtai.night-page/1';
export const NIGHT_VERDICTS_SCHEMA = 'gtai.night-verdicts/1';
/** The id of the page Poof itself keeps beside the runner's nights: the Studio threads the owner marked ready. */
export const STUDIO_NIGHT_ID = 'studio';

/** The page's three answers, in `page_lib.mjs` OPTIONS order (0 = "Yes / as recommended", 1 = "No", 2 = "Play first"). */
export const NIGHT_CHOICES = ['yes', 'no', 'play-first'] as const;
export type NightChoice = (typeof NIGHT_CHOICES)[number];
export const NIGHT_CHOICE_LABEL: Record<NightChoice, string> = {
  yes: 'Yes / as recommended',
  no: 'No',
  'play-first': 'Play first',
};

export const NIGHT_NOTE_MAX = 2000;

/** One call for the owner. `key` is `<laneId>#<i>` (i = index in that lane's calls) or `shared#<i>`. */
export interface NightCall {
  key: string;
  question: string;
  /** '' when the lane gave none. */
  recommendation: string;
}

export interface NightLane {
  id: string;
  name: string;
  commits?: number;
  verdict: string;
  got: string[];
  weak: string[];
  calls: NightCall[];
  /** Served through `/api/games/[gameId]/nights/[night]/media?lane=&n=`; unservable ones keep their reason. */
  media: (DecisionMedia & { caption?: string })[];
}

/** One recorded answer (wire and disk share this shape). */
export interface NightVerdict {
  key: string;
  question: string;
  choice: NightChoice;
  note?: string;
}

/** `<pageDir>/verdicts.json` on disk. */
export interface NightVerdictsFile {
  schema: typeof NIGHT_VERDICTS_SCHEMA;
  night: string;
  /** ISO time of the last submit. */
  at: string;
  calls: NightVerdict[];
}

/** One night root, as the night list shows it. */
export interface NightSummary {
  night: string;
  /** The root folder's base name, e.g. `gtai-n39`. */
  root: string;
  /** True when `<pageDir>/lanes.json` exists and parsed. */
  hasPage: boolean;
  lanes: number;
  calls: number;
  /** Calls without a recorded verdict. Every call when `problem` names verdicts.json: say "can not be read", not this number. */
  openCalls: number;
  /** Why lanes.json (`hasPage` false) or verdicts.json (`hasPage` true) exists but can not be used. Omitted when both are fine or absent. */
  problem?: string;
  /** ISO mtime of lanes.json; omitted without a page. */
  at?: string;
}

export interface NightsList {
  gameId: string;
  readAt: string;
  configured: boolean;
  reason?: string;
  /** Newest first (by night number). */
  nights: NightSummary[];
}

export interface NightPage {
  gameId: string;
  night: string;
  readAt: string;
  title?: string;
  lede?: string;
  /** Raw lines from `how_to_play` (headings start with '# '). */
  howToPlay: string[];
  sharedCalls: NightCall[];
  lanes: NightLane[];
  verdicts?: NightVerdictsFile;
  /** Anything that could not be read, named (never silently dropped). */
  problems: string[];
}

/** `POST /api/games/[gameId]/nights/[night]/verdicts` body: the whole batch, one submit. */
export interface NightVerdictsSubmit {
  calls: NightVerdict[];
}
