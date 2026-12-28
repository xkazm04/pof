/**
 * A question or an agent's draft (prototype `hall.js` `single`): the recorded answer, the draft (confirm as proposed /
 * change / later) or the owner's own answer, beside the art of its subject, what it depends on and what it unblocks.
 * A draft is never shown as an answer. Where the decision does not read as proven, it says why.
 */
import { decisionOf } from './docket';
import { Icon } from './Icon';
import { Prose } from './Prose';
import { Provenance } from './StudioMatter';
import { Question, Related, siblingsOf, type MatterProps } from './parts';
import { draftOf, isPlainAnswer, isReadOnly, wordlessPick } from './reply';
import { hallDate } from './format';
import { atStr } from './json';
import m from './Matters.module.css';
import ui from './ui.module.css';
import { WordlessAnswers } from './WordlessAnswers';
import { PickStamp } from '@/components/floor/provenance/PickStamp';
import { DecisionLegend } from '@/components/floor/provenance/DecisionLegend';

export function ArtPanel({ src }: { src: string }) {
  return (
    <div className={m.artpanel}>
      {/* eslint-disable-next-line @next/next/no-img-element -- theme art served as a file */}
      <img src={src} alt="" />
    </div>
  );
}

export function Deps({ e, d, jump }: Pick<MatterProps, 'e' | 'd' | 'jump'>) {
  const dec = e.decision;
  if (!dec) return null;
  const of = (ids: string[]) => ids.map((k) => decisionOf(d, k));
  return (
    <>
      <Related label="Depends on" items={of(dec.dependsOn)} onJump={jump} />
      <Related label="Unblocks" items={of(dec.unblocks)} onJump={jump} />
    </>
  );
}

/** On a question the agent was to draft first (`who`): why there is no draft to confirm. */
const AGENT_DRAFTS = 'An agent usually drafts this one; none has yet.';

export function DecisionMatter(p: MatterProps) {
  const { e, d, q, update, art, jump, record, recorded, pick } = p;
  const dec = e.decision;
  if (!dec) return null;
  const plain = isPlainAnswer(e);
  const wordless = wordlessPick(e, q);
  const says = wordless === 'agent' ? 'What the agent should know (optional)' : wordless === 'na' ? 'Why this game does not need it (optional)' : 'Your answer';
  const draft = draftOf(dec);
  const text = draft ?? dec.answer ?? dec.reason;
  const label = draft ? 'Agent proposal' : plain ? (isReadOnly(e, q) ? 'With the agent' : dec.reason ? dec.stateLabel : says) : dec.state === 'asked' ? 'Recorded answer' : dec.stateLabel;
  const inArea = !dec.unblocks.length && !dec.dependsOn.length ? d.decisions.filter((x) => x !== e && x.area === e.area).slice(0, 3) : [];
  return (
    <>
      <Question title={dec.question} lede={<Provenance e={e} d={d} jump={jump} record={record} />} />
      <div className={m.folio}>
        <article className={`${ui.card} ${m.paper}`}>
          <div className={ui.between}>
            <div className={`${ui.label} ${m.labelDeep}`}>{label}</div>
            {draft && !recorded ? (
              <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={() => update({ mode: 'own', note: q.note || draft })}>
                <Icon name="note" size={16} /> Edit draft
              </button>
            ) : null}
          </div>
          {!plain ? <Prose text={text} className={m.bigtext} />
            : isReadOnly(e, q) ? <Prose text="The agent works the answer out from the game and records it here. Until then you can still answer it yourself." className={m.bigtext} />
              : (
                <>
                  {dec.reason ? <><Prose text={dec.reason} /><div className={ui.label}>{says}</div></> : null}
                  <textarea className={m.own} placeholder={wordless ? 'Optional…' : 'Write your answer here…'} aria-label={says} value={q.note} onChange={(ev) => update({ note: ev.target.value })} />
                  {recorded ? null : <div className={m.wordless}><WordlessAnswers e={e} q={q} pick={pick} />{dec.who === 'ask' ? null : <span className={ui.by}>{AGENT_DRAFTS}</span>}</div>}
                </>
              )}
          {draft && dec.answer ? <><div className={ui.label}>Recorded answer until you confirm</div><Prose text={dec.answer} /></> : null}
          {dec.answer ? <div className={ui.by}><PickStamp who={dec.answeredBy} when={dec.answeredAt ? hallDate(dec.answeredAt, true) : undefined} /></div> : null}
          {dec.unproven?.length ? <><div className={ui.label}>Not proven</div><Prose text={dec.unproven.join('\n\n')} /></> : null}
          <div className={m.source}><Icon name="file" size={16} />{atStr(dec, 'source') ?? dec.stateBasis}</div>
        </article>
        <div className={m.aside}>
          <ArtPanel src={art(e.symbol)} />
          <Deps e={e} d={d} jump={jump} />
          <Related label="Open work" items={siblingsOf(d, e).filter((x) => x.op?.open)} onJump={jump} />
          <Related label={`In ${dec.areaLabel}`} items={inArea} onJump={jump} />
          <DecisionLegend current={dec.state} />
        </div>
      </div>
    </>
  );
}
