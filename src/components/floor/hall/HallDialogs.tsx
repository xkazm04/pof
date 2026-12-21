/**
 * The Hall's dialogs (prototype `hall.js` `record` / `brief` / `agents` / `session` / `edit` / `help`): the record of
 * a matter with its sources, a round's brief, agent activity (measured; demo only labelled), the session log of what
 * the doors recorded, the note editor, and the shortcuts.
 */
import { useState } from 'react';
import type { FloorHall } from '@/lib/floor/types';
import type { Docket, Entry } from './docket';
import type { Draft } from './reply';
import { HallDialog, Fold, DialogEntry } from './HallDialog';
import { Related } from './parts';
import { Prose } from './Prose';
import { Deps } from './DecisionMatter';
import { cap, count, hallDate } from './format';
import { at, atArr, atStr } from './json';
import css from './Dialog.module.css';
import ui from './ui.module.css';

export interface LogEntry {
  key: number; entryId: string; name: string; action: string; says: string;
  status: 'sending' | 'recorded' | 'refused'; result?: string; at: string;
}

export function RecordDialog({ e, d, hall, onJump, onClose }: { e: Entry; d: Docket; hall: FloorHall; onJump: (id: string) => void; onClose: () => void }) {
  const raw = e.decision ?? e.voice ?? e.op;
  const src = [...(raw?.src ?? []), ...(e.exploration?.src ?? [])];
  const dec = e.decision;
  const ex = e.exploration;
  const reqs = atArr(ex, 'requests');
  return (
    <HallDialog title={`${e.name} · Record`} onClose={onClose} testId="hall-record">
      {dec ? (
        <div className={ui.rounded}>
          {dec.answer ? <><strong>{dec.stateLabel} · {dec.answeredBy}, {hallDate(dec.answeredAt)}</strong><p>{dec.answer}</p></>
            : dec.proposal ? <><strong>Proposed draft</strong><p>{dec.proposal}</p></> : dec.reason ? <><strong>{dec.stateLabel}</strong><p>{dec.reason}</p></> : 'No recorded answer.'}
        </div>
      ) : null}
      {e.op ? (
        <>
          <DialogEntry title={e.op.title} meta={hallDate(e.op.at, true)}><Prose text={e.op.detail} /></DialogEntry>
          {e.op.settledAt ? <DialogEntry title={cap(e.op.status)} meta={hallDate(e.op.settledAt, true)}><Prose text={atStr(e.op, 'agentReply') ?? atStr(e.op, 'settledNote')} /></DialogEntry> : null}
        </>
      ) : null}
      {e.voice ? (
        <>
          <DialogEntry title={atStr(e.voice, 'stateMeaning') ?? e.state}><Prose text={e.voice.role} /></DialogEntry>
          {at(e.voice, 'cast') ? <DialogEntry title={atStr(at(e.voice, 'cast'), 'label') ?? 'Cast'} meta={`Cast · ${hallDate(atStr(at(e.voice, 'cast'), 'at'), true)}`}><Prose text={atStr(at(e.voice, 'cast'), 'description')} /></DialogEntry> : null}
          {e.voiceRounds.map((r) => (
            <Fold key={r.n} title={`Round ${r.n} · ${r.status}`}>
              <DialogEntry title="Brief" meta={hallDate(r.createdAt, true)}><Prose text={r.brief} /></DialogEntry>
              {r.takes.map((t) => <DialogEntry key={t.id} title={t.label} meta={t.verdict}><Prose text={t.note ?? t.description} /></DialogEntry>)}
            </Fold>
          ))}
        </>
      ) : null}
      {ex ? (
        <Fold title={`Notes & replies · ${count(reqs.length, 'request')}`} open>
          {reqs.map((z, i) => (
            <DialogEntry key={i} title={`Request · ${atStr(z, 'state') ?? ''}`} meta={hallDate(atStr(z, 'createdAt'), true)}>
              <Prose text={atStr(z, 'direction')} />
              {atStr(z, 'agentReply') ? <><strong>Agent reply · {hallDate(atStr(z, 'settledAt'), true)}</strong><Prose text={atStr(z, 'agentReply')} /></> : null}
            </DialogEntry>
          ))}
        </Fold>
      ) : null}
      {dec ? (
        <>
          <Related label="Delivery & work" items={d.ops.filter((o) => o.linkedId === e.id || o.otherId === e.id)} onJump={onJump} />
          <Deps e={e} d={d} jump={onJump} />
          <Fold title={`History · ${dec.history.length}`} open>
            {[...dec.history].reverse().map((h, i) => <DialogEntry key={i} title={h.what ?? h.kind} meta={`${h.who} · ${hallDate(h.at, true)}`} />)}
          </Fold>
          <DialogEntry title={dec.dimension}><Prose text={dec.question} /><p>{dec.stateBasis}</p></DialogEntry>
        </>
      ) : null}
      <Related label="Linked decisions" items={[e.linkedId ? d.byId.get(e.linkedId) : undefined, e.otherId ? d.byId.get(e.otherId) : undefined]} onJump={onJump} />
      <Fold title={`Sources · ${src.length}`}>
        {src.map((k) => <DialogEntry key={k} title={k}>{hall.sources[k] ? <p>{atStr(hall.sources[k], 'ref')}</p> : <p>Not described in this read model.</p>}</DialogEntry>)}
      </Fold>
    </HallDialog>
  );
}

export function BriefDialog({ e, q, onRecord, onClose }: { e: Entry; q: Draft; onRecord: () => void; onClose: () => void }) {
  const rd = e.rounds.find((r) => r.n === q.round) ?? e.rounds.at(-1);
  if (!rd) return null;
  return (
    <HallDialog title={`Round ${rd.n} · ${rd.blind ? 'Blind council' : cap(rd.by)}`} onClose={onClose}>
      <DialogEntry title="Brief" meta={hallDate(rd.createdAt, true)}><Prose text={rd.direction ?? 'No brief recorded.'} /></DialogEntry>
      {rd.variants.map((v) => <DialogEntry key={v.id} title={v.ref + (v.seat ? ` · ${v.seat}` : '')}><Prose text={v.summary} />{v.ownerNote ? <p>{v.ownerNote}</p> : null}</DialogEntry>)}
      {rd.variants.some((v) => v.spike) ? <p>Spike pages are not served here: their posters stand in.</p> : null}
      <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={onRecord}>See full record</button>
    </HallDialog>
  );
}

export function AgentsDialog({ hall, d, agentArt, onJump, onClose }: { hall: FloorHall; d: Docket; agentArt: string; onJump: (id: string) => void; onClose: () => void }) {
  const live = hall.agents.measured;
  return (
    <HallDialog title="Agent activity" onClose={onClose}>
      <div className={css.agenthero}>
        {/* eslint-disable-next-line @next/next/no-img-element -- theme art served as a file */}
        <img src={agentArt} alt="" />
        <div><h3>{count(live.value, 'agent')} working</h3><span className={ui.by}>Measured {live.at ? `on ${hallDate(live.at)}` : ''}</span></div>
      </div>
      <Related label={`With agents · ${d.agentOps.length}`} items={d.agentOps} onJump={onJump} />
      {!d.agentOps.length ? <p>No open operations assigned to agents.</p> : null}
      <Related label="Work history" items={d.ops.filter((x) => x.op?.kind === 'work-run')} onJump={onJump} />
      {hall.agents.demo.length ? (
        <Fold title="Demo agents · illustrative only">
          {hall.agents.demo.map((z) => <DialogEntry key={z.id} title={`Demo · ${z.role} · ${z.agent}`} meta={`${z.minutes} min`}><p>{z.task}</p></DialogEntry>)}
        </Fold>
      ) : null}
      <Fold title="Measurement"><p>{live.source}</p></Fold>
    </HallDialog>
  );
}

export function SessionDialog({ log, title, onJump, onClose }: { log: LogEntry[]; title: string; onJump: (id: string) => void; onClose: () => void }) {
  return (
    <HallDialog title="This session" onClose={onClose} testId="hall-session">
      <p>What you sent from the Hall of {title} since the page opened. Each write went through its door and is recorded there; the doors keep no undo, so answer again to change one.</p>
      {log.length ? log.map((l) => (
        <DialogEntry key={l.key} title={`${l.action} · ${l.name}`} meta={`${l.at.slice(11, 16)} UTC · ${l.status === 'recorded' ? 'Recorded' : l.status === 'refused' ? 'Refused' : 'Sending'}`}>
          <p>{l.says}</p>
          {l.result ? <p>{l.result}</p> : null}
          <button type="button" className={`${ui.btn} ${ui.link}`} onClick={() => onJump(l.entryId)}>Open record</button>
        </DialogEntry>
      )) : <div className={ui.rounded}>Nothing sent yet.</div>}
    </HallDialog>
  );
}

export function EditDialog({ title, initial, saveLabel, onSave, onClose }: { title: string; initial: string; saveLabel: string; onSave: (text: string) => void; onClose: () => void }) {
  const [text, setText] = useState(initial);
  return (
    <HallDialog title={title} onClose={onClose}>
      <textarea className={css.editor} aria-label="Write your response" rows={8} value={text} autoFocus onChange={(ev) => setText(ev.target.value)} />
      <div className={ui.between}>
        <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={onClose}>Cancel</button>
        <button type="button" className={`${ui.btn} ${ui.primary}`} onClick={() => onSave(text)}>{saveLabel}</button>
      </div>
    </HallDialog>
  );
}

const KEYS: [string, string][] = [
  ['J / K', 'Next or previous queue item'], ['/', 'Search across the Hall'], ['1 – 9', 'Choose an option or play a voice'],
  ['P', 'Pick the voice you are listening to'], ['Enter', 'Confirm the selected option'], ['Ctrl Enter', 'Confirm from the note field'],
  ['N', 'Write a note'], ['H', 'Record, sources and replies'], ['C', 'Compare alternatives'], ['Space', 'Play or pause the voice or the clips'],
  ['Ctrl K', 'Find anything'], ['Esc', 'Close a layer, then return to the plan'],
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <HallDialog title="Keyboard shortcuts" onClose={onClose}>
      {KEYS.map(([k, t]) => <div key={k} className={css.shortcut}><kbd>{k}</kbd>{t}</div>)}
    </HallDialog>
  );
}
