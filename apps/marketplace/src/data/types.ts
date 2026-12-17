// The marketplace's data model, as the shelf prototype actually reads it. These are SAMPLE games
// (an app-local fixture labelled as samples); a Standard listing contract belongs to the marketplace
// service program, not here.
//
// Convention: an absent optional value is an omitted key, never `null` (the JSON copies in data/
// had their nulls dropped on import; see PROVENANCE.md).

export type FrameworkId = 'decision-story' | 'web-action';

export type Audience = 'everyone' | 'teen' | 'mature' | 'adult';
export type AiMode = 'none' | 'player' | 'developer' | 'device';
export type AiFallback = 'authored' | 'required';
export type CheckResult = 'pass' | 'fail';

export interface SampleGame {
  /** `g000`..`g239`. Covers: /art/shelf/covers/<id>-xs.webp, <id>-s.webp (see artSizes.json). */
  readonly id: string;
  readonly title: string;
  readonly maker: string;
  readonly framework: FrameworkId;
  /** A `Genre.id`; data.test.ts checks every one exists. */
  readonly genre: string;
  readonly lengthMinutes: number;
  /** `one-sitting` reads as "N min"; `runs` as "N min / run". */
  readonly session: 'one-sitting' | 'runs';
  readonly logline: string;
  /** The art brief the cover was drawn from. Never shown by the shelf. */
  readonly scene: string;
  readonly ai: { readonly mode: AiMode; readonly fallback: AiFallback };
  readonly rating: {
    readonly audience: Audience;
    readonly descriptors: {
      readonly sexual: 'none' | 'suggestive' | 'nudity' | 'explicit';
      readonly violence: 'none' | 'mild' | 'strong' | 'graphic';
      readonly themes: readonly string[];
    };
  };
  /** Free or paid. Prices are undecided, so no price exists. */
  readonly commercial: boolean;
  /** Present only on fan works (free games only). */
  readonly fanWork?: { readonly sources: readonly string[] };
  readonly tags: readonly string[];
  readonly certificate: {
    readonly state: 'gated';
    readonly checks: {
      readonly security: CheckResult;
      readonly knowhow: CheckResult;
      readonly editorialTells: CheckResult;
      readonly fingerprint: 'unique' | 'similar';
      readonly compliance: CheckResult;
      readonly humanGate: CheckResult;
    };
  };
  readonly releasedOrder: number;
  readonly source: 'hand-written sample' | 'generated filler for scale';
}

export interface GamesFile {
  readonly note: string;
  /** The nine games of stage B (the first collection), in order. */
  readonly stageB: readonly string[];
  readonly games: readonly SampleGame[];
}

export interface Genre {
  readonly id: string;
  readonly framework: FrameworkId;
  /** `decision` for decision story, `action` for web action. */
  readonly group: 'decision' | 'action';
  readonly name: string;
  readonly short: string;
  /** The gameplay-screen vocabulary every drawing of the genre must show (art brief, not UI copy). */
  readonly screen: string;
  /** Art base name: /art/shelf/genres/<img>.webp, <img>-s.webp, <img>-xs.webp. */
  readonly img: string;
  readonly hook: string;
  /** Craft-library subjects the genre leans on (only subjects the library covers). */
  readonly knows: readonly string[];
  /** The first direction a creator would give for this genre. */
  readonly ask: string;
  /** SVG path data on the 24-unit icon grid (stroke, no fill). */
  readonly icon: string;
}

export interface Framework {
  readonly id: FrameworkId | 'more';
  readonly name: string;
  readonly what: string;
  readonly status: string;
}

export interface Platform {
  readonly studio: {
    readonly name: string;
    readonly nameNote: string;
    readonly what: string;
    readonly license: string;
    readonly runsWhere: string;
  };
  /** `name` is absent: the marketplace name is not decided. */
  readonly marketplace: {
    readonly name?: string;
    readonly nameNote: string;
    readonly what: string;
    readonly audiences: readonly string[];
  };
  readonly stages: { readonly A: string; readonly B: string; readonly C: string };
  readonly frameworks: readonly Framework[];
  readonly antiSlop: { readonly problem: string; readonly mechanisms: readonly string[] };
  readonly certification: {
    readonly where: string;
    readonly antiCheat: string;
    readonly tiers: readonly string[];
    readonly certificateStates: { readonly unverified: string; readonly rederived: string; readonly gated: string };
  };
  readonly aiAtRuntime: {
    readonly what: string;
    readonly modes: Readonly<Record<AiMode, string>>;
    readonly fallback: Readonly<Record<AiFallback, string>>;
  };
  readonly provenance: string;
  readonly freeAndPaid: string;
  readonly adult: {
    readonly policy: string;
    readonly gate: string;
    readonly hardLine: string;
    readonly descriptors: {
      readonly sexual: readonly string[];
      readonly violence: readonly string[];
      readonly themes: readonly string[];
    };
    readonly audiences: readonly Audience[];
  };
  readonly privacy: string;
  readonly notYetDecided: readonly string[];
  readonly realGameInDevelopment: {
    readonly title: string;
    readonly what: string;
    /** Prototype paths (`img/gtai/<name>.jpg`); use `getRealGameArt()` for the served webp + thumbnail. */
    readonly art: readonly string[];
    readonly artNote: string;
  };
}

/** One piece of GTAI concept art as served: full webp and its `-t` thumbnail. */
export interface ConceptArt {
  readonly src: string;
  readonly thumb: string;
}
