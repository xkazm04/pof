/**
 * A row's coverage evidence, opened inline under it (the prototype's `room.js` `inspector`, `catalog.js` `metadata`
 * and `evidence`): its picture, id, name and line; Open detail when it has an L2; Same pattern; its fields; its
 * production steps, item lists, quest acceptance and how each facet is measured. Rooms that open every row's L2
 * directly (achievements, economy) have no inline panel (owner, B1).
 */
import type { JsonValue } from '@/lib/floor/types';
import type { Entry, RoomIndex } from '../model/catalog';
import { fieldText, fmt, label } from '../model/text';
import { Icon } from '../parts/Icon';
import { StateWord } from '../parts/StateMark';
import { Reference, Thumb, type RowCtx } from './PunchRow';
import c from './controls.module.css';
import s from './inspector.module.css';

const OMIT = new Set('name subtitle id image syn coverage items steps detail description text byState'.split(' '));
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const obj = (v: JsonValue | undefined): Record<string, JsonValue> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? v : {});

export function Metadata({ d }: { d: Entry }) {
  const props = Object.entries(d.row).filter(([k, v]) => !OMIT.has(k) && v !== undefined && v !== null && typeof v !== 'object');
  const lists = Object.entries(d.row).filter(([k, v]) => !OMIT.has(k) && Array.isArray(v) && v.every((x) => typeof x !== 'object'));
  return (
    <dl className={s.props}>
      {[...props, ...lists].map(([k, v]) => (
        <div key={k}><dt>{label(k)}</dt><dd>{(Array.isArray(v) ? v : [v]).map((x) => fieldText(x, k)).join(', ')}</dd></div>
      ))}
    </dl>
  );
}

export function Evidence({ d, idx }: { d: Entry; idx: RoomIndex }) {
  const r = d.row;
  const items = Object.entries(obj(r.items)).filter(([, v]) => Array.isArray(v) && v.length > 0);
  const steps = Array.isArray(r.steps) ? r.steps.map(obj) : [];
  return (
    <>
      {idx.steps.length > 0 && (
        <details className={s.evidence} open>
          <summary>{`Production steps \u00B7 ${idx.steps.length}`}</summary>
          {idx.steps.map((f) => (
            <div key={f.key} className={s.evLine}><b>{f.label}</b><StateWord raw={r.coverage[f.key]} />{r.detail?.[f.key] && <small>{r.detail[f.key]}</small>}</div>
          ))}
        </details>
      )}
      {items.map(([k, list]) => (
        <details key={k} className={s.evidence}>
          <summary>{`${label(k)} \u00B7 ${Array.isArray(list) ? list.length : 0}`}</summary>
          {(Array.isArray(list) ? list : []).map((x, i) => {
            const o = obj(x);
            return <div key={i} className={s.evLine}><b>{str(o.label)}</b><StateWord raw={str(o.state)} /><small>{str(o.note)}</small></div>;
          })}
        </details>
      ))}
      {steps.length > 0 && (
        <details className={s.evidence} open>
          <summary>Quest acceptance</summary>
          {steps.map((x, i) => <div key={i} className={s.evLine}><b>{str(x.label)}</b><StateWord raw={str(x.status)} /><small>{str(x.detail)}</small></div>)}
        </details>
      )}
      {idx.fs.length > 0 && (
        <details className={s.evidence}>
          <summary>How coverage is measured</summary>
          {idx.fs.map((f) => <div key={f.key} className={s.evLine}><b>{f.label}</b><StateWord raw={r.coverage[f.key]} /><small>{f.source}</small></div>)}
        </details>
      )}
    </>
  );
}

export interface InspectorProps {
  d: Entry;
  idx: RoomIndex;
  ctx: RowCtx;
  actName?: string;
  linked: boolean;
  onOpen: (d: Entry) => void;
  onAct?: (act: string) => void;
  onPattern: (sig: string) => void;
  onImage: (d: Entry) => void;
}

export function Inspector({ d, idx, ctx, actName, linked, onOpen, onAct, onPattern, onImage }: InspectorProps) {
  const r = d.row;
  const same = idx.entries.filter((x) => x.sig === d.sig).length;
  const act = str(r.act);
  return (
    <div className={s.inspector}>
      <div className={s.about}>
        {str(r.image) && (
          <button type="button" className={s.image} aria-label="Inspect picture" onClick={() => onImage(d)}>
            <Thumb d={d} ctx={ctx} /><Icon name="expand" />
          </button>
        )}
        <div>
          <div className={s.eyebrow}>{d.id}</div>
          <h2>{d.name}<Reference d={d} /></h2>
          <p>{str(r.text) || str(r.description) || d.sub}</p>
          {idx.hasActs && act && onAct && (
            <button type="button" className={c.quiet} onClick={() => onAct(act)}>{`Open ${actName ?? 'act'}`}<Icon name="right" /></button>
          )}
          {linked && <button type="button" className={c.solid} onClick={() => onOpen(d)}>Open detail <Icon name="open" /></button>}
          <button type="button" className={c.quiet} onClick={() => onPattern(d.sig)}><Icon name="layers" />{`Same pattern \u00B7 ${fmt(same)}`}</button>
        </div>
        <Metadata d={d} />
      </div>
      <div className={s.proof}><Evidence d={d} idx={idx} /></div>
    </div>
  );
}
