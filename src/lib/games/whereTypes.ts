/**
 * Where it stands — the Cockpit's top strip (client-safe: no fs). Spark game-cockpit, 2026-12-13.
 *
 * Replaces the hand-kept "Now" of games/gtai/STATE.md: every figure is COUNTED by a named reader on the server
 * (`whereItStands.ts`), never written by a person or a model. A reader that fails adds a line to `problems` and
 * omits its figure (absent = unknown, never 0).
 */
import type { NightSummary } from '@/lib/games/nights/nightTypes';

export interface WhereItStands {
  gameId: string;
  readAt: string;
  /**
   * Where files go. `game`: the game's own folder, for everything the game uses (omitted when it has none or it can not be
   * resolved). `poof`: Poof's folder for this game, for what only helps to make it (concepts, references, captures).
   */
  folders: { game?: string; poof: string };
  /** The game repo's HEAD on its main branch (short sha) and that commit's subject; omitted when no repo. */
  main?: { sha: string; subject: string; at: string };
  /** The newest night with a page. */
  lastNight?: NightSummary;
  /** Open design asks on the decisions board. */
  openDecisions?: number;
  /** Images without a keep/drop across all art rounds. */
  artUnjudged?: number;
  problems: string[];
}
