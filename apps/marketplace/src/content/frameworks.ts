// The shelf's per-framework copy, moved verbatim from the prototype's FRAMEWORK_COPY
// (poof-shelf/site/genres.js). Framework facts (name, what, status) stay in data/platform.json.
import type { FrameworkId } from '@m/data/types';

export interface FrameworkCopy {
  /** The spread's one-line description. */
  readonly line: string;
  /** The cover panel's ribbon. */
  readonly ribbon: string;
  /** The check the scene's third beat names, and its line. */
  readonly proof: string;
  readonly proofLine: string;
}

export const FRAMEWORK_COPY: Readonly<Record<FrameworkId, FrameworkCopy>> = {
  'decision-story': {
    line: 'Branching stories. Scenes, choices, characters and consequences, all in one game file. No scripting.',
    ribbon: 'One file. Every choice remembered.',
    proof: 'Story walk',
    proofLine: 'Every branch walked. Dead ends found before a player hits one.',
  },
  'web-action': {
    line: 'Browser games in the classic genres: role-playing, shooters, tactics, mechs, platformers and racing. They play in a tab, with nothing to install.',
    ribbon: 'Any genre. Played in a tab.',
    proof: 'Balance sweep',
    proofLine: 'Simulators run the numbers before anyone plays.',
  },
};
