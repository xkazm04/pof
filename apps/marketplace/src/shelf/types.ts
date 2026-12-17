// The shapes the shelf's client islands receive. Server components read src/data/load.ts and project
// the sample data down to these, so the browser never gets the art briefs (`scene`) or the full genre
// records, and no client module imports the JSON.
import type { AiFallback, AiMode, FrameworkId, SampleGame } from '@m/data/types';

/** A sample game as the shelf's islands need it (no art brief), with its cover as served. */
export interface ShelfGame {
  readonly id: string;
  readonly title: string;
  readonly maker: string;
  readonly framework: FrameworkId;
  readonly genre: string;
  readonly lengthMinutes: number;
  readonly session: 'one-sitting' | 'runs';
  readonly logline: string;
  readonly ai: { readonly mode: AiMode; readonly fallback: AiFallback };
  readonly rating: SampleGame['rating'];
  readonly commercial: boolean;
  readonly fanWork?: { readonly sources: readonly string[] };
  readonly tags: readonly string[];
  readonly checks: SampleGame['certificate']['checks'];
  readonly releasedOrder: number;
  /** The cover as served: largest copy and its `srcset` (see getCoverArt). */
  readonly art: { readonly src: string; readonly srcSet: string };
}

/** A genre as the islands need it: name, glyph, art and the agent brief. */
export interface ShelfGenre {
  readonly id: string;
  readonly framework: FrameworkId;
  readonly name: string;
  /** SVG path data on the 24-unit grid. */
  readonly icon: string;
  readonly img: string;
  readonly hook: string;
  readonly knows: readonly string[];
  readonly ask: string;
}

export interface ShelfFramework {
  readonly id: FrameworkId;
  readonly name: string;
}

/** GTAI: Uprising, the real game in development (the "In development" layer). */
export interface RealGame {
  readonly title: string;
  readonly art: readonly { readonly src: string; readonly thumb: string }[];
}

/** Which stage of the prototype a route is: A the creator launch, B the first collection, C the store. */
export type Stage = 'A' | 'B' | 'C';
/** The prototype's view names, kept for the CSS hooks (`.shelf[data-view=spread]`). */
export type View = 'home' | 'spread' | 'idea';
