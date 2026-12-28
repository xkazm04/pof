/** The answers a question takes without a word written (`reply.ts`, `wordlessOf`), numbered after its options. */
import { WORDLESS, wordlessOf, wordlessPick } from './reply';
import type { MatterProps } from './parts';
import o from './Ops.module.css';
import ui from './ui.module.css';

export function WordlessAnswers({ e, q, pick, after = 0 }: Pick<MatterProps, 'e' | 'q' | 'pick'> & { after?: number }) {
  const list = wordlessOf(e), chosen = wordlessPick(e, q);
  if (!list.length || (e.answered && !q.again)) return null;
  return (
    <div className={o.review} role="group" aria-label="Answer without writing">
      {list.map((k, i) => (
        <button key={k} type="button" className={`${ui.btn} ${o.choice}`} aria-pressed={chosen === k} data-pick={k} onClick={() => pick(k)}>
          <kbd>{after + i + 1}</kbd>{WORDLESS[k]}
        </button>
      ))}
    </div>
  );
}
