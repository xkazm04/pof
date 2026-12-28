// Copy the prototype kept in its scripts, moved here verbatim so each lives in one place.
// Sources: poof-shelf/site/main.js (moves), market.js (earned), genres.js (makes/ships), core.js (proofs,
// runtime), store.js (aiLong).
import type { AiMode } from '@m/data/types';
import type { MarkStatus } from '../parts';

/** Stage A cover, below the fold: the three moves that follow the choice. `to` is resolved by the cover. */
export interface Move {
  readonly img: string;
  readonly title: string;
  readonly body: string;
  readonly to: 'genres' | 'agent' | 'what-poof-does';
  readonly label: string;
}
export const MOVES: readonly Move[] = [
  {
    img: 'more',
    title: 'Pick a genre',
    body: 'Sixteen starting points across two frameworks. Each page shows what your agent reads, makes and checks first.',
    to: 'genres',
    label: 'See the genres',
  },
  {
    img: 'handoff',
    title: 'Paste one sentence',
    body: 'One sentence for your AI coding agent, such as Claude Code or OpenAI Codex. Your agent sets up Poof on your computer and opens a first game to play. Copy the sentence from a genre page and it names that genre.',
    to: 'agent',
    label: 'See the sentence',
  },
  {
    img: 'loop',
    title: 'Direct the build',
    body: 'Agents plan, build and verify in a loop. You decide what is good. Simulators and automatic quality checks cover the rest.',
    to: 'what-poof-does',
    label: 'What Poof does',
  },
];

/** Stage B: how a game earns its place. */
export const EARNED: readonly { readonly img: string; readonly title: string; readonly body: string }[] = [
  {
    img: 'cert',
    title: 'Certified where it was made',
    body: 'A certifier runs on the maker’s own machine and checks security, craft rules, originality, ratings and asset rights.',
  },
  {
    img: 'challenge',
    title: 'Checked again here',
    body: 'The marketplace responds with a one-time challenge and repeats the checks itself, so a doctored report will not match.',
  },
  { img: 'judge', title: 'Approved by a person', body: 'A person approves every game before it is listed. Nothing lists itself.' },
];

/** The genre scene's beats 2 and the closing rows, per framework (decision story first). */
export type MarkRow = readonly [MarkStatus, string];
export const SCENE_ROWS: Readonly<Record<'story' | 'action', { readonly makes: readonly MarkRow[]; readonly ships: readonly MarkRow[] }>> = {
  story: {
    makes: [
      ['today', 'Key art and character sheets that keep the whole cast consistent'],
      ['today', 'A casting sheet for each character, then voice lines'],
      ['today', 'A record of where every asset came from'],
    ],
    ships: [
      ['today', 'Its starter game plays in a browser tab, with nothing for players to install'],
      ['build', 'Characters can talk with the player live, with scripted lines as the fallback'],
      ['build', 'Certified on your machine, then approved by a person'],
    ],
  },
  action: {
    makes: [
      ['today', 'Key art, icons and texture sets in one consistent style'],
      ['today', 'Music and sound from the media studio'],
      ['today', 'A record of where every asset came from'],
    ],
    ships: [
      ['today', 'Its starter game plays in a browser tab, with nothing for players to install'],
      ['build', 'Certified on your machine, then approved by a person'],
    ],
  },
};

/** The six checks of a (sample) certificate, with the certificate field each reads. */
export const PROOFS: readonly { readonly name: string; readonly body: string; readonly check: 'security' | 'knowhow' | 'editorialTells' | 'fingerprint' | 'compliance' | 'humanGate' }[] = [
  { name: 'Security', body: 'The game runs in a sandbox. Network access and key isolation are checked.', check: 'security' },
  {
    name: 'Genre rules',
    body: 'Agents work through a pack of craft rules for each genre. The first two packs have 12 and 13 rules.',
    check: 'knowhow',
  },
  {
    name: 'Editorial review',
    body: 'A model reviews the writing. Generic phrasing can fail a game before it reaches a person.',
    check: 'editorialTells',
  },
  { name: 'Originality', body: 'A fingerprint comparison screens out games too similar to existing work.', check: 'fingerprint' },
  {
    name: 'Content & rights',
    body: 'Ratings, licenses and the source of each asset are checked. Paid games need commercial rights.',
    check: 'compliance',
  },
  { name: 'Human review', body: 'A person has the final word. Only games they approve appear here.', check: 'humanGate' },
];

/** Game details: what the AI mode means for the player (short form). */
export const RUNTIME_SHORT: Readonly<Record<AiMode, string>> = {
  none: 'No AI runs while you play, so no model or key is needed.',
  player: 'Bring your own AI provider and key. A separate broker keeps the key out of the game.',
  developer: 'The maker hosts the model.',
  device: 'The model runs on your device.',
};

/** The store's reader: the same, long form. */
export const RUNTIME_LONG: Readonly<Record<AiMode, string>> = {
  none: 'No AI runs while you play, so no model or key is needed.',
  player: 'Bring your own AI provider and key. A separate small program at its own web address holds the key, so the game itself never sees it.',
  developer: 'The maker runs the model as a service.',
  device: 'Uses a model running on your own device.',
};
