/** Above a pair that stands in a list of the pane: which one of how many it is, and the way to the next without going back to the list. */
import shared from '../story/Story.module.css';
import type { ListName, Through } from './through';
import s from './Combat.module.css';

const WORDS: Readonly<Record<ListName, string>> = { different: 'Different in the test before', alive: 'Still alive when the time ran out' };

export function Steps({ through, onStep }: { through: Through; onStep: (dir: 1 | -1) => void }) {
  if (through.at < 0) return null;
  return (
    <div className={s.steps} role="group" aria-label={WORDS[through.list]} data-role="combat-steps">
      <p role="status">{WORDS[through.list]}: {through.at + 1} of {through.pairs.length}</p>
      {through.pairs.length > 1 && (
        <>
          <button type="button" className={shared.button} aria-keyshortcuts="Shift+N" onClick={() => onStep(-1)}>Previous</button>
          <button type="button" className={shared.button} aria-keyshortcuts="N" onClick={() => onStep(1)}>Next</button>
        </>
      )}
    </div>
  );
}
