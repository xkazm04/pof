/**
 * A question or an agent's draft (prototype `hall.js` `single`): the recorded answer, the draft (confirm as proposed /
 * change / later) or the owner's own answer, beside the art of its subject, what it depends on and what it unblocks.
 * A draft is never shown as an answer. Where the decision does not read as proven, it says why.
 */
import type { Entry } from './docket';
import { Icon } from './Icon';
import { Prose } from './Prose';
import { Provenance } from './StudioMatter';
import { Question, Related, siblingsOf, type MatterProps } from './parts';
import { draftOf, isPlainAnswer } from './reply';
import { hallDate } from './format';
import { atStr } from './json';
import m from './Matters.module.css';
import ui from './ui.module.css';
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
  const of = (ids: string[]) => ids.map((k) => d.byId.get(k)).filter((x): x is Entry => !!x);
  return (
    <>
      <Related label="Depends on" items={of(dec.dependsOn)} onJump={jump} />
      <Related label="Unblocks" items={of(dec.unblocks)} onJump={jump} />
    </>
  );
}

export function DecisionMatter(p: MatterProps) {
  const { e, d, q, update, art, jump, record, recorded } = p;
  const dec = e.decision;
  if (!dec) return null;
  const plain = isPlainAnswer(e);
  const draft = draftOf(dec);
  const text = draft ?? dec.answer ?? dec.reason;
  const label = draft ? 'Agent proposal' : plain ? 'Your answer' : dec.stateLabel;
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
          {plain
            ? <textarea className={m.own} placeholder="Write your answer here…" aria-label="Your answer" value={q.note} onChange={(ev) => update({ note: ev.target.value })} />
            : <Prose text={text} className={m.bigtext} />}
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
