/**
 * A Studio round (prototype `hall.js` `decision` + `roundBar` + `provenance`, `match.js` scrubber): the round bar,
 * what the round's answer became, Play together and one shared scrubber for every clip, Compare, the option grid.
 */
import type { ReactNode } from 'react';
import { hasVisual, requestWord, type Docket, type Entry } from './docket';
import { Icon } from './Icon';
import { VariantTile } from './VariantTile';
import { NoOptions, QuestionNotice } from './QuestionState';
import { Question, Tag, siblingsOf, type MatterProps } from './parts';
import { hallDate, cap, count } from './format';
import m from './Matters.module.css';
import ui from './ui.module.css';
import { Tooltip } from '@/components/ui/Tooltip';

export interface RoundChip { n: number; title?: string }

export function RoundBar({ rounds, current, onRound, extra, children }: {
  rounds: RoundChip[]; current: number; onRound: (n: number) => void; extra?: ReactNode; children?: ReactNode;
}) {
  const many = rounds.length > 1;
  const last = rounds.at(-1)?.n;
  return (
    <div className={m.rounds} data-role="hall-round-bar">
      <span className={ui.label}>Round</span>
      {rounds.map((r) => (
        <Tooltip key={r.n} content={r.title} multiline>
        <button type="button" className={`${ui.btn} ${m.rd}`} aria-pressed={r.n === current} onClick={() => onRound(r.n)}>
          {r.n}{r.n === last && many ? ' · Latest' : ''}
        </button>
        </Tooltip>
      ))}
      {extra}
      {children}
    </div>
  );
}

/** What became of the matter's answer: a conflict, a pick awaiting the agent, a reply. */
export function Provenance({ e, d, jump, record }: { e: Entry; d: Docket; jump: (id: string) => void; record: () => void }) {
  const sibs = siblingsOf(d, e);
  const conflict = sibs.find((o) => o.choices.length);
  if (conflict) {
    return <button type="button" className={`${ui.btn} ${m.prov}`} onClick={() => jump(conflict.id)}><Icon name="cross" size={15} /><span>Conflicting answers</span><Icon name="right" size={13} /></button>;
  }
  const inbox = sibs.filter((o) => o.op?.kind === 'inbox').sort((a, b) => String(b.op?.at).localeCompare(String(a.op?.at)))[0];
  const req = e.exploration?.requests?.at(-1);
  const pending = !!inbox?.op?.open;
  const words = pending ? (inbox?.op?.subKind === 'decide-for-me' ? 'Left to the agent' : 'Pick awaiting application')
    : [e.decision?.answer && !inbox ? 'Confirmed' : '', inbox ? cap(inbox.op?.status) : '', req ? (req.agentReply ? 'Agent replied' : req.state === 'pending' ? requestWord(req.state) : `Request ${requestWord(req.state).toLowerCase()}`) : ''].filter(Boolean).join(' · ');
  if (!words) return null;
  return (
    <Tooltip content="Recorded answer and hand-off history">
    <button type="button" className={`${ui.btn} ${m.prov}`} onClick={record}>
      <Icon name={pending ? 'clock' : 'chat'} size={16} /><span>{words}</span><Icon name="right" size={14} />
    </button>
    </Tooltip>
  );
}

export function StudioMatter(p: MatterProps) {
  const { e, d, q, update, jump, record, brief, compare, clips } = p;
  const rd = e.rounds.find((r) => r.n === q.round) ?? e.rounds.at(-1);
  if (!rd) return <NoOptions {...p} />;
  const bs = rd.variants;
  const vids = bs.filter((b) => b.clip);
  const pics = bs.filter(hasVisual).length;
  // Clip lengths are media facts from ingest; while a source omits them the scrubber spans a minute and says so.
  const known = vids.map((b) => b.clip?.seconds).filter((x): x is number => x !== undefined && x > 0);
  const maxT = known.length ? Math.min(...known) : 60;
  const info = vids.length ? (known.length ? `${vids.some((b) => b.cover) ? 'Posters & clips' : 'Clips'} · Up to ${Math.round(Math.max(...known))}s` : `${count(vids.length, 'clip')} · lengths not measured yet`)
    : bs.some((b) => b.entry) ? 'Press Play on an option to try it. Nothing runs until you do.'
      : rd.direction && rd.direction.length < 151 ? rd.direction : '';
  const cols = bs.length <= 3 ? bs.length : bs.length === 4 ? 2 : bs.length <= 6 ? 3 : bs.length <= 8 ? 4 : 5;
  const grid = [m.grid, pics ? m.visual : m.words, bs.length > 3 ? m.many : '', bs.length === 4 && pics === 4 ? m.four : '',
    bs.length >= 6 && pics ? m.board : '', cols === 1 ? m.one : ''].filter(Boolean).join(' ');
  const chips = e.rounds.map((r) => ({ n: r.n, title: [r.by === 'council' ? 'Council' : cap(r.by), hallDate(r.createdAt), r.direction ?? ''].filter(Boolean).join(' · ') }));
  return (
    <>
      <Question title={e.exploration?.question ?? e.decision?.question ?? e.name} />
      <QuestionNotice e={e} />
      <div className={m.bar}>
        <RoundBar rounds={chips} current={rd.n} onRound={(n) => update({ round: n })}
          extra={<button type="button" className={`${ui.btn} ${ui.text}`} onClick={brief}><Icon name="file" size={15} /> Brief</button>} />
        <Provenance e={e} d={d} jump={jump} record={record} />
        <span className={ui.spacer} />
        {rd.by === 'council' ? <Tag>{rd.blind ? 'Blind council' : 'Council'}</Tag> : null}
        {rd.blind && bs.every((v) => !v.maker) ? <Tag>Makers hidden until you pick</Tag> : null}
        {vids.length ? (
          <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={() => clips.toggle()}>
            <Icon name={clips.playing ? 'pause' : 'play'} size={15} /> {clips.playing ? 'Pause all' : 'Play together'}
          </button>
        ) : null}
        {e.variants.length > 1 ? <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={() => compare(undefined, true)}><Icon name="compare" /> Compare</button> : null}
      </div>
      {info || vids.length ? (
        <div className={m.dir}>
          <span>{info}</span>
          {vids.length ? (
            <label className={m.sync}>
              <input type="range" min={0} max={maxT} step={0.05} value={Math.min(clips.t, maxT)} aria-label="Scrub all clips together" data-role="hall-shared-scrubber"
                onChange={(ev) => { clips.toggle(false); clips.seek(Number(ev.target.value)); }} />
              <output>{clips.t.toFixed(1)}s</output>
            </label>
          ) : null}
        </div>
      ) : null}
      <div className={grid} style={{ ['--cols' as string]: String(cols) }}>
        {bs.map((v, i) => <VariantTile key={v.id} v={v} i={i} total={bs.length} pics={pics} {...p} />)}
      </div>
    </>
  );
}
