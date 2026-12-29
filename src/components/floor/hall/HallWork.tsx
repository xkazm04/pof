/**
 * The Hall's main surface (prototype `hall.js` `work` / `htop` / `links` / `steps` / `local`): the meta bar (back,
 * state tag, where the matter lives, Record, i / n with step buttons), the recorded banner, the matter, and the fixed
 * reply bar. On a question, a council stands above the matter (`CouncilSection`), asked for from the reply bar. An
 * empty view offers the way back, or the hand-off when the queue is clear.
 */
import { useState, type ReactNode, type RefObject } from 'react';
import { NetConnections } from '@/components/floor/net/GameNet';
import type { FloorSource } from '@/components/floor/data/floorSource';
import type { Entry } from './docket';
import type { ReplyPlan, ReplyMode } from './reply';
import { Icon, type IconName } from './Icon';
import { ConflictMatter } from './ConflictMatter';
import { StudioMatter } from './StudioMatter';
import { DecisionMatter } from './DecisionMatter';
import { OperationMatter } from './OperationMatter';
import { CastingMatter } from './CastingMatter';
import { ReplyBar } from './ReplyBar';
import { CouncilSection, canAskCouncil } from './CouncilSection';
import { Tag, type MatterProps } from './parts';
import { cap, daysOld } from './format';
import { atNum } from './json';
import hall from './HallApp.module.css';
import w from './Work.module.css';
import ui from './ui.module.css';
import { Tooltip } from '@/components/ui/Tooltip';

export interface HallWorkProps {
  p: MatterProps | null;
  readNode?: FloorSource['netNode'];
  /** The named item is not in the Hall: this stands in the matter's place, with no reply bar. */
  gone?: ReactNode;
  plan: ReplyPlan | null;
  index: number;
  total: number;
  back: string | null;
  sending: boolean;
  noteRef: RefObject<HTMLTextAreaElement | null>;
  empty: { title: string; text: string; action: string; art: string; handoff?: { says: string; busy: boolean } };
  onBack: () => void;
  /** The way back to the list, only where the matter hides it (a phone). */
  onList?: () => void;
  onStep: (n: number) => void;
  onEmpty: () => void;
  onHandoff: () => void;
  onAgain: () => void;
  onNote: (note: string) => void;
  onMode: (m: ReplyMode) => void;
  onExpand: () => void;
  onConfirm: () => void;
  /** What just happened to an answer: over the reply bar, never on it. */
  notice: string | null;
}

export const HallNotice = ({ text }: { text: string }) => <div className={w.notice} data-role="hall-notice" role="status"><span>{text}</span></div>;

function metaOf(e: Entry): { text: string; icon: IconName; tone?: 'danger' | 'fresh' } {
  const conflict = e.choices.length > 0;
  const warning = conflict || (e.gate && !!e.op?.open) || e.voice?.state === 'temp';
  const text = conflict ? 'Conflicting answers' : e.stale ? `Stale · ${daysOld(atNum(e.op, 'ageDays'))}`
    : e.gate && e.op?.open ? 'Failed check' : e.kind === 'op' ? `${e.state} · ${cap(e.op?.status)}` : e.state;
  const icon: IconName = conflict ? 'cross' : warning ? 'problem' : e.kind === 'voice' ? 'mic' : e.fresh ? 'sun' : e.decision?.settled ? 'check' : e.kind === 'op' ? 'ops' : 'decision';
  return { text, icon, tone: warning ? 'danger' : e.fresh ? 'fresh' : undefined };
}

function Place({ p }: { p: MatterProps }) {
  const { e, d, openRoom } = p;
  const areaLabel = e.decision?.areaLabel;
  const own = e.rooms.find((k) => d.roomLabel(k) === areaLabel);
  const links = e.rooms.filter((k) => d.roomLabel(k) && d.roomLabel(k) !== areaLabel).slice(0, 2);
  return (
    <div className={w.place}>
      {e.kind === 'decision' ? (
        <>
          {own ? <button type="button" className={`${ui.btn} ${ui.link}`} onClick={() => openRoom(own)}>{areaLabel}<Icon name="ext" size={13} /></button> : <span>{areaLabel}</span>}
          <Icon name="right" size={13} /><b>{e.name}</b>
        </>
      ) : e.kind === 'op' ? <span>{d.areaName(e.area) ?? ''}</span> : null}
      {e.kind !== 'voice' ? links.map((k) => (
        <button key={k} type="button" className={`${ui.btn} ${ui.link}`} onClick={() => openRoom(k)}>{d.roomLabel(k)}<Icon name="ext" size={13} /></button>
      )) : null}
    </div>
  );
}

function Matter({ p }: { p: MatterProps }) {
  const e = p.e;
  if (e.choices.length) return <ConflictMatter {...p} />;
  if (e.kind === 'decision') return e.exploration ? <StudioMatter {...p} /> : <DecisionMatter {...p} />;
  if (e.kind === 'voice') return <CastingMatter {...p} />;
  return <OperationMatter {...p} />;
}

export function HallWork(props: HallWorkProps) {
  const { p, plan, index, total, back, sending, noteRef, empty, onBack, onList, onStep, onEmpty, onHandoff } = props;
  /** The matter a council is being asked about. */
  const [asking, setAsking] = useState('');
  if (props.gone) return <main className={w.work} aria-label="The matter">{props.gone}</main>;
  if (!p || !plan) {
    return (
      <main className={w.work} aria-label="The matter">
        <div className={w.empty}>
          {/* eslint-disable-next-line @next/next/no-img-element -- theme art served as a file */}
          <img src={empty.art} alt="" />
          <h2 className={hall.title}>{empty.title}</h2>
          <p>{empty.text}</p>
          <button type="button" className={`${ui.btn} ${ui.primary}`} onClick={onEmpty}>{empty.action}</button>
          {empty.handoff ? (
            <>
              <button type="button" className={`${ui.btn} ${ui.bordered}`} disabled={empty.handoff.busy} onClick={onHandoff}>Move to production: hand off to the agent</button>
              <p className={ui.by}>{empty.handoff.says}</p>
            </>
          ) : null}
        </div>
      </main>
    );
  }
  const e = p.e;
  const meta = metaOf(e);
  const dense = (e.kind === 'decision' && !!e.exploration) || e.kind === 'voice';
  return (
    <main className={w.work} aria-label="The matter">
      <div className={`${ui.scroll} ${w.read}`}>
        <div key={e.id} className={`${w.content} ${dense ? w.dense : ''} ${w.arrive}`}>
          <div className={w.meta}>
            {onList ? <button type="button" className={`${ui.btn} ${ui.bordered}`} data-role="hall-to-list" onClick={onList}><Icon name="back" size={16} /> All items</button> : null}
            {back ? <Tooltip content={`Back to ${back}`}><button type="button" className={`${ui.btn} ${ui.sq}`} aria-label={`Back to ${back}`} onClick={onBack}><Icon name="back" size={16} /></button></Tooltip> : null}
            <span className={w.metaTag}><Tag tone={meta.tone}><Icon name={meta.icon} size={15} />{meta.text}</Tag></span>
            <Place p={p} />
            <span className={ui.spacer} />
            <Tooltip content="Record, notes and history (H)"><button type="button" className={`${ui.btn} ${ui.text}`} onClick={p.record}><Icon name="clock" size={16} /> Record</button></Tooltip>
            <div className={w.steps}>
              <span>{index < 0 ? '–' : index + 1} <span>/</span> {total}</span>
              <button type="button" className={`${ui.btn} ${ui.sq}`} aria-label="Previous item (K)" disabled={total < (index < 0 ? 1 : 2)} onClick={() => onStep(-1)}><Icon name="up" size={16} /></button>
              <button type="button" className={`${ui.btn} ${ui.sq}`} aria-label="Next item (J)" disabled={total < (index < 0 ? 1 : 2)} onClick={() => onStep(1)}><Icon name="down" size={16} /></button>
            </div>
          </div>
          {p.recorded ? <div className={ui.local}><Icon name="check" /> Recorded · {p.recorded}</div> : null}
          {p.warning ? <div className={ui.local} role="alert">{p.warning}</div> : null}
          <CouncilSection p={p} asking={asking === e.id} onClose={() => setAsking('')} />
          <Matter p={p} />
          {props.readNode && e.decision && <NetConnections readNode={props.readNode} gameId={p.d.gameId} id={'decision:' + e.decision.dimension} />}
        </div>
      </div>
      <div className={w.reply} data-role="hall-reply">
        {props.notice ? <HallNotice text={props.notice} /> : null}
        <ReplyBar ref={noteRef} e={e} q={p.q} plan={plan} recorded={p.recorded} sending={sending}
          onAgain={props.onAgain} onNote={props.onNote} onMode={props.onMode} onExpand={props.onExpand} onSkip={() => onStep(1)} onConfirm={props.onConfirm}
          onRecord={p.record} onJump={p.jump} onCouncil={canAskCouncil(p.d, e) ? () => setAsking(e.id) : undefined} />
      </div>
    </main>
  );
}
