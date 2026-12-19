// Build-time access to data/showcase.json: the ten "Made with Poof" games on /showcase/ (real, playable
// browser games, not the 240 samples). Server components read it here; the page's client island gets props.
import showcaseJson from '../../data/showcase.json';

/** One showcase game. The numbers are measured facts from the build run; nothing else is claimed. */
export interface ShowcaseGame {
  readonly id: string;
  readonly title: string;
  readonly genre: string;
  /**
   * The marketplace genre (`data/genres.json` id) whose starter "Make your own game" hands the agent for this game.
   * `test/agent-handoff.test.ts` checks every one exists.
   */
  readonly starterGenre: string;
  /** One line about the game, for a first-time visitor. */
  readonly logline: string;
  /** The agent's working time on the game, in hours (one decimal). */
  readonly hours: number;
  readonly commits: number;
  /** Frame rate measured at 1080p. */
  readonly fps: number;
  /** The game's controls, as its own report lists them. */
  readonly controls: readonly string[];
}

export interface ShowcaseFile {
  readonly note: string;
  /** The game the page opens on. */
  readonly featured: string;
  /** The one AI agent that built each game. */
  readonly agent: string;
  readonly engine: string;
  /** How the hours split: the first evening and the night after. */
  readonly split: { readonly eveningHours: number; readonly overnightHours: number };
  readonly games: readonly ShowcaseGame[];
}

const file = showcaseJson as unknown as ShowcaseFile;

export function getShowcase(): ShowcaseFile {
  return file;
}
