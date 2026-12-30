/**
 * Operations (prototype `hall.js` `judge` / `evidence` / `operation` / `reviewChoices`): a stale judge review with its
 * failing steps (lowest score first), a failed check beside the standard it measures against, and any other
 * operation as a folio with its cause, next action, recipe and delivery; a council run has its own matter. Words come from the records.
 */
import type { OpenFile } from '@/lib/floor/model/shared';
import { ProofButton } from '../l2/proof/ProofButton';
import { useProofDesk } from '../l2/proof/ProofHost';
import { Icon } from './Icon';
import { Prose } from './Prose';
import { ArtPanel, Deps } from './DecisionMatter';
import { Question, Related, Tag, siblingsOf, type MatterProps } from './parts';
import { draftOf, failingOf } from './reply';
import { ThoughtMatter } from './ThoughtMatter';
import { isThought } from './thoughtModel';
import { WordlessAnswers } from './WordlessAnswers';
import { CouncilRunMatter } from './CouncilRunMatter';
import { cap, daysOld, hallDate, sentence } from './format';
import { at, atArr, atNum, atStr, num } from './json';
import o from './Ops.module.css';
import ui from './ui.module.css';
import { PickStamp } from '@/components/floor/provenance/PickStamp';
import { Tooltip } from '@/components/ui/Tooltip';

export const REVIEW_CHOICES = [['recheck', 'Request recheck', 'Ask for fresh evidence.'], ['review', 'Mark reviewed', 'Leave the failed result on record.']] as const;

function ReviewChoices({ q, pick }: Pick<MatterProps, 'q' | 'pick'>) {
  return (
    <div className={o.review}>
      {REVIEW_CHOICES.map(([id, name, hint], i) => (
        <Tooltip key={id} content={hint} multiline>
        <button type="button" className={`${ui.btn} ${o.choice}`} aria-pressed={q.pick === id} data-pick={id} onClick={() => pick(id)}>
          <kbd>{i + 1}</kbd>{name}
        </button>
        </Tooltip>
      ))}
    </div>
  );
}

function Judge({ e, q, pick, art }: MatterProps) {
  const rows = failingOf(e);
  const w = rows[0];
  const passing = atNum(e.op, 'passing') ?? 0;
  const detail = e.op?.detail?.replace(/^Worst: .*?scored \d+ \([^)]+\): /, '');
  return (
    <>
      <Question title={e.name} aside={<ReviewChoices q={q} pick={pick} />}
        lede={`${rows.length} of ${rows.length + passing} judged steps failed. Latest verdict: ${daysOld(atNum(e.op, 'ageDays'))}.`} />
      <div className={o.judge} data-role="hall-evidence">
        <article className={ui.card}>
          <div className={o.hero}>
            {/* eslint-disable-next-line @next/next/no-img-element -- theme art served as a file */}
            <img src={art(e.symbol)} alt="" />
            <div><span className={`${ui.label} ${o.label}`}>Lowest score</span><strong>{atNum(w, 'score') ?? '?'}</strong></div>
          </div>
          <div className={o.judgebody}>
            <h3>{atStr(w, 'step')}</h3>
            <div className={`${ui.by} ${o.by}`}>{atStr(w, 'entity')} · {hallDate(atStr(w, 'judgedAt'))}</div>
            <Prose text={detail} />
          </div>
        </article>
        <div className={`${ui.card} ${o.table} ${ui.scroll}`}>
          <table>
            <caption>Failed steps <span>{rows.length} failed · {passing} passed</span></caption>
            <thead><tr><th>Step / Entity</th><th>Judged</th><th>Score</th></tr></thead>
            <tbody>
              {rows.map((f, i) => {
                const s = num(at(f, 'score')) ?? 0;
                return (
                  <tr key={i}>
                    <td>{atStr(f, 'step')}<small>{atStr(f, 'entity')}</small></td>
                    <td>{hallDate(atStr(f, 'judgedAt'))}</td>
                    <td><span className={o.score} style={{ ['--score' as string]: `${s}%` }}><i />{s}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

/** The file a failed check names, as the reader of the Hall carried it; nothing where it names none that can be opened. */
function Report({ e, d, media }: Pick<MatterProps, 'e' | 'd' | 'media'>) {
  const { ctx, node } = useProofDesk(d.gameId, (path, size) => media(path, size?.w));
  const report = at(e.op, 'report') as OpenFile | undefined;
  return report ? <div className={o.report}><ProofButton ctx={ctx} open={report} label="Open the report" />{node}</div> : null;
}

function Evidence({ e, d, q, pick, art, jump, media }: MatterProps) {
  const linked = e.linkedId ? d.byId.get(e.linkedId) : undefined;
  const problem = linked ? siblingsOf(d, linked).find((x) => x.op?.kind === 'problem' && x.op.open) : undefined;
  const status = cap(e.op?.status);
  return (
    <>
      <Question title={linked ? `The check on ${linked.name} failed` : e.op?.title ?? e.name} aside={<ReviewChoices q={q} pick={pick} />}
        lede={`Checked ${hallDate(atStr(e.op, 'checkedAt') ?? e.op?.at, true)}`} />
      <div className={o.evidence} data-role="hall-evidence">
        <div className={`${ui.card} ${o.evidart}`}>
          <div className={o.evidhead}><div className={`${ui.label} ${o.label}`}>{[e.op?.subKind ?? 'Check', status].join(' · ')}</div><b>{status}</b></div>
          {/* eslint-disable-next-line @next/next/no-img-element -- theme art served as a file */}
          <img src={art(e.symbol)} alt="" />
          <span>{d.areaName(e.area) ?? e.state}</span>
          <div className={o.code}>{e.op?.title}</div>
          <Report e={e} d={d} media={media} />
        </div>
        <div className={`${ui.card} ${o.context}`}>
          <div className={`${ui.label} ${o.labelDeep}`}>What this check measures against</div>
          {linked?.decision ? (
            <>
              <div className={ui.row}>
                <button type="button" className={`${ui.btn} ${o.detailink}`} onClick={() => jump(linked.id)}>{linked.name}<Icon name="ext" /></button>
                <Tag>{linked.decision.stateLabel}</Tag>
              </div>
              <Prose text={linked.decision.proposal ?? linked.decision.answer ?? linked.decision.question} />
              {problem ? (
                <div className={o.related}>
                  <div className={ui.label}>Related problem · {problem.waiting ? 'For you' : 'With agent'}</div>
                  <button type="button" className={`${ui.btn} ${ui.rel} ${o.relFlat}`} onClick={() => jump(problem.id)}><span>{problem.name}</span><Icon name="right" size={17} /></button>
                </div>
              ) : <Deps e={linked} d={d} jump={jump} />}
            </>
          ) : <p>The standard this check measures against ({e.linkedId ?? 'no decision linked'}) is not in this read model.</p>}
        </div>
      </div>
    </>
  );
}

function Generic({ e, d, q, pick, art, media, jump }: MatterProps) {
  const op = e.op;
  if (!op) return null;
  const action = at(op, 'action');
  const recipe = at(op, 'recipe');
  const linked = e.linkedId ? d.byId.get(e.linkedId) : undefined;
  const links = at(op, 'links');
  const delivery = atStr(op, 'agentReply') ?? atStr(op, 'settledNote') ?? (atStr(op, 'waitingOn') ? sentence(atStr(op, 'waitingOn')) : undefined);
  return (
    <>
      {/* A question is headed by what it asks; every other folio by its kind and state. */}
      <Question title={op.kind === 'ask' && !e.choices.length ? e.name : `${e.state} · ${cap(op.status)}`} aside={<WordlessAnswers e={e} q={q} pick={pick} />}
        lede={[atStr(op, 'by'), op.at && hallDate(op.at, true), op.settledAt ? `Closed ${hallDate(op.settledAt)}` : ''].filter(Boolean).join('  ·  ')} />
      <div className={o.folio}>
        <article className={`${ui.card} ${o.paper}`}>
          <h3>{op.title}</h3>
          <Prose text={op.detail} />
          {atStr(op, 'taskReport') && <details><summary>Task report and findings</summary><Prose text={atStr(op, 'taskReport')} /></details>}
          {atStr(op, 'cause') ? <><div className={ui.label}>Cause</div><Prose text={atStr(op, 'cause')} /></> : null}
          <Prose text={atStr(op, 'note')} />
          {atStr(op, 'yourNote') ? <><div className={ui.label}>Your note</div><Prose text={atStr(op, 'yourNote')} /></> : null}
          {action ? (
            <>
              <div className={`${ui.label} ${o.labelDeep}`}>{atStr(action, 'who')} · {op.open ? 'Next action' : 'Requested'}</div>
              <Prose text={atStr(action, 'what')} />
              {atArr(action, 'choices').map((c, i) => <p key={i}><b>{atStr(c, 'label')}</b> · {atStr(c, 'then')}</p>)}
            </>
          ) : null}
          {recipe ? (
            <>
              <h3>{atStr(recipe, 'title')}</h3>
              <Prose text={atStr(recipe, 'summary')} />
            </>
          ) : null}
          <Report e={e} d={d} media={media} />
          {delivery ? <><div className={`${ui.label} ${o.labelDeep}`}>{op.open ? 'Delivery' : atStr(op, 'agentReply') ? 'Agent reply' : 'Resolution'}</div><Prose text={delivery} /></> : null}
        </article>
        <div className={ui.related}>
          {linked?.pic ? (
            // eslint-disable-next-line @next/next/no-img-element -- game media served as a file
            <img className={o.opimg} src={media(linked.pic, 384)} alt="" />
          ) : <ArtPanel src={art(e.symbol)} />}
          <Related label="Linked records" items={[linked, d.byId.get(atStr(links, 'work') ?? ''), d.byId.get(atStr(links, 'thought') ?? ''), d.byId.get(atStr(links, 'voice') ?? '')]} onJump={jump} />
          {linked?.decision?.answer || linked?.decision?.proposal ? (
            <div className={ui.rounded}>
              <strong>{!linked.decision.answer ? 'Proposed draft' : draftOf(linked.decision) ? 'Recorded answer' : linked.decision.stateLabel}</strong>{linked.decision.answer ? <> <PickStamp who={linked.decision.answeredBy} /></> : null}
              <p>{linked.decision.answer ?? linked.decision.proposal}</p>
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}

export function OperationMatter(p: MatterProps) {
  if (isThought(p.e)) return <ThoughtMatter {...p} />;
  if (p.e.op?.kind === 'council-run') return <CouncilRunMatter {...p} />;
  if (p.e.stale) return <Judge {...p} />;
  if (p.e.gate && (p.e.op?.open || p.e.answered)) return <Evidence {...p} />;
  return <Generic {...p} />;
}

