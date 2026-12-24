/**
 * Where a Studio question stands, said on the question itself: who asked and that no options are up yet (with the
 * agent's waiting draft, which stays answerable), that the agent asks to reopen a settled decision, or that the pick
 * made here is no longer the decision's answer.
 */
import { questionState } from './docket';
import { Icon } from './Icon';
import { Prose } from './Prose';
import { Question, type MatterProps } from './parts';
import { draftOf } from './reply';
import { hallDate } from './format';
import m from './Matters.module.css';
import ui from './ui.module.css';

export function QuestionNotice({ e }: Pick<MatterProps, 'e'>) {
  const ex = e.exploration, dec = e.decision;
  if (!ex || !dec) return null;
  const { reopen } = questionState(dec, ex);
  const old = ex.superseded ? e.variants.find((v) => v.pickedEarlier) : undefined;
  const says = reopen
    ? `The agent asks to reopen this. You settled it: ${dec.answer ? `\u201C${dec.answer}\u201D` : dec.stateLabel}. Pick an option to replace that answer, or set the question aside to keep it.`
    : ex.superseded
      ? `${old ? `You picked ${old.ref} here` : 'You picked here'}, but the decision has been answered differently since. ${ex.superseded.answer ? `The answer now: \u201C${ex.superseded.answer}\u201D` : 'It is open again.'} Pick an option to make it the answer.`
      : null;
  return says ? <p className={ui.remark} data-role="hall-question-notice">{says}</p> : null;
}

export function NoOptions(p: MatterProps) {
  const { e, q, update, recorded } = p;
  const ex = e.exploration, dec = e.decision;
  if (!ex || !dec) return null;
  const draft = draftOf(dec);
  const answer = typeof dec.answer === 'string' ? dec.answer : dec.answer === undefined ? undefined : JSON.stringify(dec.answer);
  const who = ex.openedBy ?? 'an agent';
  return (
    <>
      <Question title={ex.question} />
      <p className={ui.remark} data-role="hall-no-options">
        Asked by {who} on {hallDate(typeof ex.createdAt === 'string' ? ex.createdAt : undefined, true)}. No options are up yet: {ex.studioStatus === 'generating' ? 'a council is working on them.' : 'they wait for the agent.'}
        {draft ? ' The agent\u2019s draft below can be answered now.' : ''}
      </p>
      <QuestionNotice e={e} />
      {draft || answer ? (
        <article className={`${ui.card} ${m.paper}`}>
          <div className={ui.between}>
            <div className={`${ui.label} ${m.labelDeep}`}>{draft ? 'Agent proposal' : dec.stateLabel}</div>
            {draft && !recorded ? (
              <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={() => update({ mode: 'own', note: q.note || draft })}>
                <Icon name="note" size={16} /> Edit draft
              </button>
            ) : null}
          </div>
          <Prose text={draft ?? answer} className={m.bigtext} />
          {draft && answer ? <><div className={ui.label}>Recorded answer until you confirm</div><Prose text={answer} /></> : null}
        </article>
      ) : null}
    </>
  );
}
