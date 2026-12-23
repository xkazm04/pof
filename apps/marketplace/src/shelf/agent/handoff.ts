// The agent hand-off: ONE sentence a visitor pastes into their AI coding agent. The agent fetches a light copy of
// Poof from the public repository, follows START.md there, creates the game in its own folder and opens it,
// playable. Pure: no data import, no DOM; callers pass what the page knows (genre, framework, inspiration).
import { FACTS, POOF_REPO_URL } from '@m/content/facts';

/** What the hand-off carries from the page it was opened on. Every field is optional; an absent one drops its clause. */
export interface HandoffContext {
  /** A marketplace genre (`data/genres.json` id and display name). */
  readonly genre?: { readonly id: string; readonly title: string };
  /** A framework (`data/platform.json` id and name, e.g. "Web action"). With a genre, the genre's own framework. */
  readonly framework?: { readonly id: string; readonly title: string };
  /** A game the visitor picked as a model (a showcase game's title). */
  readonly inspiration?: { readonly title: string };
}

/** How many genre starters Poof carries (`standard/starters/index.json`; equals the 16 marketplace genres). */
export const STARTER_COUNT = FACTS.onboarding.newGame.starters;

const SETUP = `Set up Poof from ${POOF_REPO_URL} by following START.md, then`;

/** The sentence to paste. Four shapes: genre (+ inspiration), framework only, nothing. */
export function startSentence(ctx: HandoffContext = {}): string {
  const { genre, framework, inspiration } = ctx;
  if (genre) {
    const starter = framework ? ` with the ${framework.title} starter` : '';
    const inspired = inspiration ? `, inspired by ${inspiration.title}` : '';
    return `${SETUP} start my ${genre.title} game${starter}${inspired}.`;
  }
  if (framework) return `${SETUP} help me pick one of its ${framework.title} starters.`;
  return `${SETUP} help me pick one of its ${STARTER_COUNT} game starters.`;
}

/** The repository as `owner/name`, the plugin marketplace's address. */
const REPO_SLUG = POOF_REPO_URL.replace(/^https?:\/\/github\.com\//, '');

/** The Claude Code route: add the repository as a plugin marketplace, then install the `poof` plugin from it. */
export const PLUGIN_COMMANDS: readonly [string, string] = [`/plugin marketplace add ${REPO_SLUG}`, '/plugin install poof@poof'];

/** START.md's steps, in plain words, for "What your agent will do". */
export const AGENT_STEPS: readonly string[] = [
  'Fetch a light copy of Poof from GitHub, not the whole studio: about 40 MB with all 16 starters, plus about 320 MB of tools it installs.',
  'Create your game in its own folder on your computer.',
  'Open it so you can play it straight away.',
  'Ask you a few questions and change the game as you answer.',
  'Offer the full Poof studio later, if you want it.',
];

/** The label under the dialog's title naming what the hand-off carries (`Racing · Web action`). */
export function handoffLabel(ctx: HandoffContext | undefined): string {
  if (!ctx) return '';
  const parts = [ctx.genre?.title, ctx.framework?.title].filter((p): p is string => !!p);
  if (ctx.inspiration) parts.unshift(`Like ${ctx.inspiration.title}`);
  return parts.join(' · ');
}

interface GenreLike {
  readonly id: string;
  readonly name: string;
  readonly framework: string;
}
interface FrameworkLike {
  readonly id: string;
  readonly name: string;
}

/**
 * The context for one genre, its framework resolved from the catalog the caller holds (server data or the
 * shelf's client catalog). An unknown genre gives no context, so the sentence falls back to "help me pick".
 */
export function genreHandoff(
  catalog: { readonly genres: readonly GenreLike[]; readonly frameworks: readonly FrameworkLike[] },
  genreId: string,
  inspiration?: string,
): HandoffContext | undefined {
  const genre = catalog.genres.find((g) => g.id === genreId);
  if (!genre) return undefined;
  const framework = catalog.frameworks.find((f) => f.id === genre.framework);
  return {
    genre: { id: genre.id, title: genre.name },
    ...(framework ? { framework: { id: framework.id, title: framework.name } } : {}),
    ...(inspiration ? { inspiration: { title: inspiration } } : {}),
  };
}

/** The context for a framework page. */
export function frameworkHandoff(framework: FrameworkLike): HandoffContext {
  return { framework: { id: framework.id, title: framework.name } };
}
