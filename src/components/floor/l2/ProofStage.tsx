'use client';

/**
 * One stage of the Proof Sheet: its band (number, name, opens the evidence), its state, and what there is to see:
 * the picture at its own shape with the other shots as contact prints under it, a clip with its transport, a voice
 * take, the main numbers, the written lore, or, when there is nothing to look at, the checklist or the reason.
 */
import type { CSSProperties } from 'react';
import type { FloorL2Item, MediaItem, Stage } from '@/lib/floor/types';
import { Noted } from '@/components/ui/Noted';
import { Tooltip } from '@/components/ui/Tooltip';
import { Icon } from '../media/Icon';
import type { ClipHandle } from '../media/ClipPlayer';
import { two } from '../media/format';
import type { DeskContext } from './L2Page';
import { recordTitle } from './recordTitle';
import { Asset, MediaNotes, Player, Still, Voice } from './MediaView';
import { checklistOf, doneOf, saidOf } from './facets';
import { basis, cap, compact, isCasting, isGif, pictures, stageName } from './media';
import { ScrollBox, StateFlag, StateLine, asRec, plain } from './parts';
import { Checklist, LoreBullets, StageText, gapReason } from './StageBits';
import { numbers } from './stats';
import { detailStats, reactionsBody, type FrameBus } from './ProofTabs';
import s from './ProofSheet.module.css';
import d from './L2Page.module.css';

export type Arms = Extract<FloorL2Item, { kind: 'character' | 'weapon' | 'ability' | 'spell' }>;

export interface ProofStageProps {
  ctx: DeskContext; item: Arms; t: Stage; i: number; shot: number;
  setShot: (n: number) => void; handle: (h: ClipHandle | null) => void; bus: FrameBus; onStats: () => void;
}

const shape = (m: MediaItem): CSSProperties => ({ ['--ar' as string]: String(m.w && m.h ? Math.min(2.4, Math.max(0.62, m.w / m.h)) : 1) });
const caption = (m: MediaItem) => plain(cap(compact(m.label)));

function StageBody({ ctx, item, t, shot, setShot, handle, bus, onStats }: Omit<ProofStageProps, 'i'>) {
  const ms = pictures(t);
  const m: MediaItem | undefined = ms[shot];
  if (!m) {
    if (t.key === 'stats') {
      const pairs = numbers(asRec(item), 7);
      if (!pairs.length) return <p className={s.none}>{t.note ? plain(t.note) : 'No values recorded.'}</p>;
      return (
        <ScrollBox label="More values">
          <dl className={s.statSpine}>{pairs.map((f) => <Noted key={f.label} note={f.note}><div><dt>{f.label}</dt><dd>{f.value}{f.unit ? <i>{f.unit}</i> : null}</dd></div></Noted>)}</dl>
          <button type="button" className={d.textBtn} onClick={onStats}>All values <Icon name="open" /></button>
        </ScrollBox>
      );
    }
    if (t.key === 'lore') return <ScrollBox label="More lore"><div className={s.loreStack}>{t.bullets?.length || t.text ? <LoreBullets t={t} /> : <StageText t={t} />}</div></ScrollBox>;
    return <ScrollBox name={stageName(t, item.kind)}><StageText t={t} ctx={ctx} /></ScrollBox>;
  }
  const prints = ms.length > 1 ? (
    <div className={s.thumbLine} role="group" aria-label="Other shots">
      {ms.map((a, j) => (
        <Tooltip key={a.path} content={caption(a)}>
        <button type="button" aria-pressed={j === shot} onClick={() => setShot(j)} aria-label={caption(a)}>
          {a.type === 'audio' ? (a.temp ? 'TEMP' : isCasting(a) ? 'Cast' : 'Line') : <Still ctx={ctx} m={a} frame={0} w={120} first />}
        </button>
        </Tooltip>
      ))}
    </div>
  ) : null;
  if (m.type === 'audio') {
    return (
      <div className={s.voiceStack}>
        {prints}
        <Voice key={m.path} ctx={ctx} m={m} bare={!!m.text} />
        {m.text ? <ScrollBox key={`${m.path}t`} label="More of the line"><p className={s.quote}>{'\u201C'}{m.text}{'\u201D'}</p></ScrollBox> : null}
      </div>
    );
  }
  return (
    <div className={s.artStack} style={shape(m)}>
      {isGif(m)
        ? <Player key={m.path} ctx={ctx} m={m} compact handle={handle} onFrame={(f) => bus.set(m.path, f)} dataRole={t.key === 'attack' ? 'l2-motion-player' : undefined} />
        : <Asset ctx={ctx} m={m} w={420} first credit={false} group={t.scope === 'group'} />}
      {prints}
      <div className={s.legend}><span>{caption(m)}</span><b>{basis(m, { group: t.scope === 'group' })}</b></div>
    </div>
  );
}

/** The evidence of one stage, large. */
export function inspectStage(ctx: DeskContext, item: Arms, t: Stage) {
  const ms = pictures(t);
  const checks = checklistOf(t);
  ctx.dialog(`${recordTitle(ctx.page)} \u00b7 ${stageName(t, item.kind)}`, (
    <>
      <StateLine state={t.state}>{t.stateNote ?? (ms.length || t.key === 'lore' || t.key === 'stats' ? t.note : gapReason(t))}</StateLine>
      {t.key === 'lore' && (t.bullets?.length || t.text) ? <LoreBullets t={{ ...t, note: undefined }} /> : t.key === 'stats' ? detailStats(asRec(item)) : null}
      {t.key !== 'lore' && checks.length ? <Checklist checks={checks} notes ctx={ctx} /> : t.key !== 'lore' && !ms.length && t.bullets?.length ? <StageText t={{ ...t, note: undefined }} ctx={ctx} /> : null}
      {ms.map((m) => (
        <section key={m.path} className={s.ePage}>
          {m.type === 'audio' ? <Voice ctx={ctx} m={m} /> : <div className={s.inlineFilm}><Player ctx={ctx} m={m} autoPlay={ms.length < 3} /></div>}
          <MediaNotes m={m} />
        </section>
      ))}
      {t.key === 'impact' ? reactionsBody(asRec(item)) : null}
    </>
  ));
}

export default function ProofStage(props: ProofStageProps) {
  const { ctx, item, t, i, shot } = props;
  const n = pictures(t).length;
  const name = stageName(t, item.kind);
  const vacant = !t.media?.length && t.key !== 'stats' && !(t.key === 'lore' && t.bullets?.length);
  const checks = checklistOf(t);
  const count = checks.length > 1 ? doneOf(checks) : undefined;
  return (
    <article className={[s.stage, vacant ? s.vacancy : ''].join(' ')} data-slot={t.key} data-role={t.key === 'impact' ? 'l2-impact-stage' : 'l2-pipeline-stage'} data-step={t.key}>
      <h2 className={s.band}>
        <button type="button" className={s.bandHead} data-hollow={vacant && !['done', 'reported', 'partial'].includes(t.state) ? '' : undefined} onClick={() => inspectStage(ctx, item, t)} aria-label={`Inspect ${name}`} data-role="l2-stage-head">
          <span>{two(i + 1)}</span><b>{name}</b><Icon name="right" size={15} />
        </button>
      </h2>
      <div className={s.stageState}>
        <StateFlag state={t.state} />
        {count ? <span className={s.count}>{count} done{saidOf(checks)}</span> : null}
        {t.scope === 'group' ? <Noted note={t.stateNote ?? ''}><span className={s.scope}>group sheet</span></Noted> : null}
        {n > 1 ? <span className={s.shots}>{two(shot + 1)}/{two(n)}</span> : null}
      </div>
      <div className={s.stageArt}><StageBody {...props} /></div>
    </article>
  );
}
