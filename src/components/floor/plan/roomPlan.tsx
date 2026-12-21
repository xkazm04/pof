/**
 * A room's content at the Plan zoom (port of the prototype's `app.js` `roomContent`): each room picks what it shows
 * from its size on screen (tier and shape), measured, not guessed. Text never shrinks below 12 px; what does not fit
 * is left out, never squeezed.
 */
import type { ReactNode } from 'react';
import r from './Room.module.css';
import { DemoTag, roomRail } from './bars';
import { GameImg } from './pictures';
import { fmt, type RoomSummary } from './summary';
import type { DemoAgent } from './types';
import type { Shape } from './geometry';

export interface RoomContent {
  text: ReactNode;
  body: ReactNode | null;
  badge: ReactNode | null;
  glyph: ReactNode | null;
  rail: ReactNode | null;
  /** The symbol's size for a big room (`--art`). */
  art?: number;
  nobody: boolean;
}

export interface ContentCtx { s: RoomSummary; W: number; H: number; tier: number; shape: Shape; agent?: DemoAgent; img: (path: string) => string }

const isMeasured = (s: RoomSummary) => s.state === 'measured' || s.state === 'partial';

export function StateWord({ s, tier }: { s: RoomSummary; tier: number }) {
  return <span className={r.word}><i aria-hidden="true">{s.honest.glyph}</i>{tier < 2 ? s.honest.short : s.honest.word}</span>;
}

export function Flags({ s }: { s: RoomSummary }) {
  if (!s.blocked && !s.waiting) return null;
  return (
    <span className={r.flags}>
      {s.blocked > 0 && <span><span className={r.x}>{'\u00D7'}</span> {s.blocked} blocked</span>}
      {s.waiting > 0 && <span>{'\u2504'} {s.waiting} waiting</span>}
    </span>
  );
}

export function AgentLine({ a }: { a: DemoAgent }) {
  return <span className={r.agent}><DemoTag />{a.agent} {'\u00B7'} {a.role}, {a.minutes} min</span>;
}

/** The figure with as much of its unit as fits (stacked under it when allowed). */
function Figure({ s, avail, numPx, canStack }: { s: RoomSummary; avail: number; numPx: number; canStack?: boolean }) {
  if (s.value === undefined) return null;
  let u = s.unit;
  const room = avail - s.valueText.length * numPx - 6;
  let stack = false;
  if (u.length * 6.6 > room && canStack && u.length * 6.6 <= avail) stack = true;
  else {
    if (u.length * 6.6 > room) u = u.split(' ').pop() ?? '';
    if (u.length * 6.6 > room) { if (canStack && u.length * 6.6 <= avail) stack = true; else u = ''; }
  }
  return <span className={`${r.fig} ${stack ? r.stack : ''}`}><b>{s.valueText}</b>{u && <em>{u}</em>}</span>;
}
export const figureStacks = (s: RoomSummary, avail: number, numPx: number) => {
  if (s.value === undefined) return false;
  const room = avail - s.valueText.length * numPx - 6;
  const u = s.unit, last = u.split(' ').pop() ?? '';
  return (u.length * 6.6 > room && u.length * 6.6 <= avail) || (u.length * 6.6 > room && last.length * 6.6 > room && last.length * 6.6 <= avail);
};

function Thumbs({ s, cols, rows, img }: { s: RoomSummary; cols: number; rows: number; img: (p: string) => string }) {
  const n = Math.min(s.images.length, cols * rows);
  if (n < 1) return null;
  const more = s.images.length - n;
  const list = s.images.slice(0, more > 0 ? n - 1 : n);
  return (
    <>
      <span className={r.real}>The game{'\u2019'}s own pictures</span>
      <span className={r.thumbs} style={{ gridTemplateColumns: `repeat(${cols},1fr)` }}>
        {list.map((im, i) => <span key={`${im.path}-${i}`}><GameImg src={img(im.path)} alt="" /></span>)}
        {more > 0 && <span className={r.more}>+{more + 1}</span>}
      </span>
    </>
  );
}

const pass = (better: string | undefined, v: number, t: number) => (better === 'lower' ? v <= t : v >= t);

export function planContent({ s, W, H, tier, shape, agent, img }: ContentCtx): RoomContent {
  const measured = isMeasured(s);
  const label = s.label;
  const glyph = s.state !== 'measured' ? <span className={r.glyph} aria-hidden="true">{s.honest.glyph}</span> : null;
  const name = <span className={r.name} data-role="l0-room-name">{label}</span>;
  let text: ReactNode = null, body: ReactNode | null = null, badge: ReactNode | null = null, art: number | undefined;
  if (shape === 'sq') {
    badge = s.value !== undefined ? <span className={r.badge} data-early={s.early || undefined}>{s.valueText}{s.early && tier >= 1 ? ' \u00B7 early' : ''}</span> : null;
    text = (
      <>
        {name}
        {!measured && tier >= 1 && H >= 92 && <StateWord s={s} tier={tier} />}
        {s.state === 'partial' && H >= 100 && <span className={r.word}><i aria-hidden="true">{'\u25D0'}</i>Partial</span>}
      </>
    );
  } else if (shape === 'wide') {
    const head = s.state === 'partial' && H < 104
      ? <>{name}<span className={r.fig}><b>{s.valueText}</b><em>{s.money ? 'USD' : s.unit.split(' ')[0]}</em></span><span className={`${r.isnot} ${r.one}`}>{'\u25D0'} {s.isNotShort}</span></>
      : <>{name}<Figure s={s} avail={W - Math.min(H - 13, W * 0.4) - 34} numPx={H < 92 ? 11 : 13} /></>;
    let more: ReactNode = null;
    if (s.state === 'partial') { if (H >= 104) more = <span className={r.isnot}>{'\u25D0'} {s.isNot}</span>; }
    else if (!measured) more = <><StateWord s={s} tier={tier} />{H >= 92 && <span className={r.sub}>{s.sub}</span>}</>;
    else if (H >= 88 || tier >= 2) more = <span className={r.sub}>{s.sub}</span>;
    const tw = W - (H - 13) - 30, tc = Math.max(2, Math.floor(tw / 46));
    text = (
      <>
        {head}{more}
        {tier >= 2 && <Flags s={s} />}
        {tier >= 2 && s.images.length > 0 && <Thumbs s={s} cols={tc} rows={tier >= 3 ? 2 : 1} img={img} />}
      </>
    );
  } else {
    const artS = Math.round(Math.max(52, Math.min(H * 0.42, W * 0.36, tier >= 3 ? 170 : 130)));
    art = artS;
    const textW = Math.max(60, W - artS - 34), cpl = textW / 6.4;
    const nameL = label.length * 8.4 > textW ? 2 : 1;
    const subTxt = s.state === 'partial' ? s.isNot : s.sub;
    const avail = H - 30;
    let used = nameL * 19 + (s.value !== undefined ? 34 : 18) + (!measured ? 18 : 0);
    const subH = Math.min(2, Math.ceil((subTxt || '').length / cpl)) * 16;
    const figW = s.images.length || s.perAct || (s.steps && tier >= 2) || s.tech ? textW : Math.max(60, W - Math.round(Math.max(52, Math.min(H - 40, W * 0.44, tier >= 3 ? 220 : 170))) - 34);
    if (figureStacks(s, figW, 17)) used += 15;
    const fits = used + subH <= avail;
    let more: ReactNode = null;
    if (s.state === 'partial') more = <span className={r.isnot}>{'\u25D0'} {s.isNot}</span>;
    else if (!measured) more = <><StateWord s={s} tier={tier} />{fits && <span className={r.sub}>{tier >= 2 && s.state !== 'decision-only' && s.note ? s.note : s.sub}</span>}</>;
    else if (fits) more = <span className={r.sub}>{s.sub}</span>;
    if (fits) used += subH;
    text = <>{name}<Figure s={s} avail={figW} numPx={17} canStack />{more}{tier >= 1 && used + 18 <= avail && <Flags s={s} />}</>;
    const textH = 8 + nameL * 19 + (s.value !== undefined ? 34 : 18) + subH + (s.blocked || s.waiting ? 18 : 0) + (agent && tier >= 2 ? 18 : 0);
    const bodyH = H - Math.max(artS, textH) - 34, bodyW = W - 22;
    if (s.images.length && bodyH > 40) {
      let cols = Math.max(3, Math.floor(bodyW / (tier >= 3 ? 62 : 48)));
      let size = (bodyW - (cols - 1) * 4) / cols;
      let rows = Math.min(4, Math.floor((bodyH - 18) / (size + 4)));
      if (rows < 1) { cols = Math.max(3, Math.floor(bodyW / 36)); size = (bodyW - (cols - 1) * 4) / cols; rows = bodyH - 18 >= size + 2 ? 1 : 0; }
      if (rows > 0) body = <Thumbs s={s} cols={cols} rows={rows} img={img} />;
    } else if (s.perAct && bodyH > 44) {
      const max = Math.max(...s.perAct.map((x) => x.beats)) || 1;
      body = (
        <span className={r.acts}>
          {s.perAct.map((a) => {
            const d = (100 * (a.byState.done ?? 0)) / (a.beats || 1), p = (100 * (a.byState.partial ?? 0)) / (a.beats || 1);
            return (
              <div key={a.id}>
                <i style={{ height: `${(100 * a.beats) / max}%` }}><b style={{ height: `${d}%` }} /><u style={{ bottom: `${d}%`, height: `${p}%` }} /></i>
                {tier >= 2 && <small>{a.label.replace('Prologue', 'Pro.').replace('Clock-Out', 'C-O')}</small>}
              </div>
            );
          })}
        </span>
      );
    } else if (s.steps && tier >= 2 && bodyH > 60) {
      const n = Math.min(s.steps.length, Math.floor((bodyH - 6) / 22));
      body = (
        <span className={r.steps}>
          {s.steps.slice(0, n).map((x, i) => {
            const cls = x.state === 'blocked' ? 'b' : x.state === 'waiting' ? 'w' : x.level === 'R4' || x.level === 'R5' ? 'p' : '';
            const w = x.state === 'blocked' ? `\u00D7 ${x.level}` : x.state === 'waiting' ? `\u2504 ${x.level}` : x.level;
            return <div key={i}><span>{x.step}</span><em data-s={cls}>{w}</em></div>;
          })}
        </span>
      );
    } else if (s.tech && tier >= 2 && bodyH > 50) {
      const mm = s.area.metrics.filter((x) => typeof x.target === 'number' && typeof x.value === 'number').slice(0, Math.floor((bodyH - 6) / 22));
      body = (
        <span className={r.steps}>
          {mm.map((x, i) => {
            const ok = pass(x.better, x.value as number, x.target as number);
            return <div key={i}><span>{x.label}</span><em data-s={ok ? 'p' : 'b'}>{ok ? '\u2713 ' : '\u00D7 '}{fmt(x.value as number)} {x.unit ?? ''}</em></div>;
          })}
        </span>
      );
    }
    if (!body) art = Math.round(Math.max(52, Math.min(H - 40, W * 0.44, tier >= 3 ? 220 : 170)));
  }
  if (agent && (tier >= 2 || (shape === 'wide' && H >= 100))) text = <>{text}<AgentLine a={agent} /></>;
  return { text, body, badge, glyph, rail: roomRail(s), art, nobody: shape === 'big' && !body };
}
