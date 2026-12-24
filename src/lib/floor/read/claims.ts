/**
 * Server-only: what a writer reported done, as the Floor Plan reads it. A record's part, a story beat, an item of a
 * character's coverage and an item of the inventory are one rule: done with a `proof` that stands
 * (`@/lib/game-status/proof`) is Done, done without is Reported done. Every other state stays as written. A page that
 * corrects a claim (a picture gone, a recording missing) does so after this.
 */
import { fileReader, partProof, type ProofRead } from '@/lib/game-status/proof';
import type { L1Coverage } from '@/lib/floor/types';
import { NAMES_NO_FILE } from './proofFile';
import { itemCoverage } from './derive';
import { perRead, type FloorGame } from './game';
import { realDirsOf } from './once';

export interface Claim { state: string; proof?: string }

/** The one reader of proofs of a read: a game's folders are looked up once, and a file named twice is looked for once. */
export const proofReader = (game: FloorGame): ProofRead =>
  perRead(game, 'proof-reader', () => fileReader(game.id, { gameRoot: game.root, realDirs: realDirsOf(game) }));

/** A state as the pages read it: `done` that is not proven is `reported`. */
export const claimState = <S extends string>(x: { state: S; proof?: string }, read: ProofRead): S | 'reported' =>
  (x.state === 'done' && !partProof(x, read).proven ? 'reported' : x.state);

export const partCoverage = (p: Claim | undefined, read: ProofRead): L1Coverage => itemCoverage(p && claimState(p, read));

/** What a done claim's proof amounts to: the file that shows it, or why the report is all there is. */
export function proofWords(p: Claim, read: ProofRead): string {
  if (!p.proof) return 'No proof is named.';
  const { proven, why } = partProof(p, read);
  return proven ? `Shown by ${p.proof}.` : why === NAMES_NO_FILE ? `Not proven: "${p.proof}" names no file.` : `Not proven: ${why}.`;
}

/** The sentence that stands beside a done claim's own mark, which says the state; nothing for any other state. */
export function claimWords(x: Claim, read: ProofRead): string | undefined {
  return x.state === 'done' ? proofWords(x, read) : undefined;
}

/** One entry of a list of labelled items: `done`, `partial`, `missing`, or what is missing from a report of done. */
export function claimClause(x: Claim, read: ProofRead): string {
  if (claimState(x, read) !== 'reported') return itemCoverage(x.state);
  const why = proofWords(x, read).replace(/\.$/, '');
  return `reported done, ${why.charAt(0).toLowerCase()}${why.slice(1)}`;
}
