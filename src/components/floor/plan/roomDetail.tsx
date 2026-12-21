/**
 * A room's content at the Detail zoom (port of the prototype's `app.js` `detailContent` and its `d*` helpers): the
 * symbol is dropped and the room shows the game's own pictures by category and richer data. An unmeasured room says
 * why it has no number, never a 0.
 */
import type { ReactNode } from 'react';
import r from './Room.module.css';
import d from './Detail.module.css';
import { Swatch, roomRail } from './bars';
import { GameImg } from './pictures';
import { AgentLine, Flags, type ContentCtx, type RoomContent } from './roomPlan';
import { LADDER, decisionWords, fmt, type RoomSummary } from './summary';

const ST_GLYPH = { done: '\u2713', partial: '\u25D0', todo: '\u25CB' } as const;
const ST_WORD = { done: 'done', partial: 'in progress', todo: 'to do' } as const;
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const sentence = (t: string) => (/[.!?]$/.test(t) ? cap(t) : `${cap(t)}.`);
const rowsFor = (h: number) => Math.max(1, Math.floor((h - 20) / 22));

function Rung({ level, proven }: { level: string; proven: boolean }) {
  const lv = Number(level.slice(1)) || 0;
  return <span className={d.rung} data-p={proven || undefined} aria-hidden="true">{[0, 1, 2, 3, 4, 5].map((i) => <i key={i} data-on={i <= lv || undefined} />)}</span>;
}

function Thumbs({ s, w, h, img }: { s: RoomSummary; w: number; h: number; img: (p: string) => string }) {
  const n = s.images.length, gp = 6, MIN = 54, hh = h - 20;
  let best = { cols: 1, rows: 1, size: 0 };
  for (let rows = 1; rows <= n; rows++) {
    const cols = Math.ceil(n / rows), size = Math.min((w - (cols - 1) * gp) / cols, (hh - (rows - 1) * gp) / rows);
    if (size > best.size) best = { cols, rows, size };
  }
  let show = n, cols = best.cols, size = Math.min(best.size, 150);
  if (best.size < MIN) {
    cols = Math.max(1, Math.floor((w + gp) / (MIN + gp)));
    const rows = Math.max(1, Math.floor((hh + gp) / (MIN + gp)));
    size = Math.min((w - (cols - 1) * gp) / cols, MIN + 8);
    show = Math.min(n, cols * rows);
    if (show < n) show = Math.max(1, show - 1);
  }
  const more = n - show, caption = size >= 92;
  return (
    <>
      <div className={d.h}><span>The game{'\u2019'}s own pictures</span><em>{n}</em></div>
      <div className={d.thumbs} style={{ gridTemplateColumns: `repeat(${cols},${size.toFixed(1)}px)` }}>
        {s.images.slice(0, show).map((im, i) => (
          <figure key={`${im.path}-${i}`} title={`${im.name}${im.state ? `, ${ST_WORD[im.state]}` : ''}${im.role ? `, ${im.role}` : ''}`}>
            <GameImg src={img(im.path)} alt={im.name} vacantClass={d.vacant} />
            {caption && <figcaption>{im.state && <em aria-hidden="true">{ST_GLYPH[im.state]}</em>}{im.name}</figcaption>}
          </figure>
        ))}
        {more > 0 && <figure className={d.more}>+{more}<small>more</small></figure>}
      </div>
    </>
  );
}

function List({ head, note, rows }: { head: [string, string]; note?: string; rows: { k: string; v: ReactNode; s?: string }[] }) {
  return (
    <>
      <div className={d.h}><span>{head[0]}</span><em>{head[1]}</em></div>
      <div className={d.list}>
        {rows.map((x, i) => <div key={i}><span>{x.k}</span><em data-s={x.s}>{x.v}</em></div>)}
        {note && <div className={d.more}><span>{note}</span></div>}
      </div>
    </>
  );
}
const take = <T,>(list: readonly T[], h: number) => {
  const rows = rowsFor(h);
  return Math.min(list.length, list.length > rows ? rows - 1 : rows);
};

function Steps({ s, h, w }: { s: RoomSummary; h: number; w: number }) {
  const list = s.steps ?? [], n = take(list, h);
  return (
    <>
      <div className={d.h}><span>Pipeline steps</span><em>{s.readyPct}% proven</em></div>
      <div className={d.list}>
        {list.slice(0, n).map((x, i) => {
          const proven = (x.level === 'R4' || x.level === 'R5') && x.state === 'reached';
          const cls = x.state === 'blocked' ? 'b' : x.state === 'waiting' ? 'w' : proven ? 'p' : '';
          const word = x.state === 'blocked' ? `\u00D7 ${x.level}${w > 230 ? ' blocked' : ''}` : x.state === 'waiting' ? `\u2504 ${x.level}${w > 230 ? ' waiting' : ''}` : `${proven ? '\u2713 ' : ''}${x.level}${w > 230 ? ` ${LADDER[x.level] ?? ''}` : ''}`;
          return <div key={i}><span><Rung level={x.level} proven={proven} />{x.step}</span><em data-s={cls}>{word}</em></div>;
        })}
        {list.length > n && <div className={d.more}><span>+{list.length - n} more steps</span></div>}
      </div>
    </>
  );
}

function Tech({ s, h }: { s: RoomSummary; h: number }) {
  const m = s.area.metrics, n = take(m, h);
  return (
    <List head={['Indicators', `${(s.tech?.met ?? 0) + (s.tech?.missed ?? 0)} with a target`]} note={m.length > n ? `+${m.length - n} more indicators` : undefined}
      rows={m.slice(0, n).map((x) => {
        const has = typeof x.value === 'number' && typeof x.target === 'number';
        const ok = has ? (x.better === 'lower' ? (x.value as number) <= (x.target as number) : (x.value as number) >= (x.target as number)) : null;
        const v = typeof x.value === 'number' ? `${fmt(x.value)} ${x.unit ?? ''}` : String(x.value ?? '');
        const bad = x.value === 'fail' || ok === false;
        return { k: x.label, v: `${bad ? '\u00D7 ' : ok ? '\u2713 ' : ''}${v}`, s: bad ? 'b' : ok ? 'p' : '' };
      })} />
  );
}

function Acts({ s }: { s: RoomSummary }) {
  const acts = s.perAct ?? [];
  const max = Math.max(...acts.map((x) => x.beats)) || 1;
  return (
    <>
      <div className={d.h}><span>Beats per act</span><em>{s.progress ? `${s.progress.done} built of ${s.value}` : ''}</em></div>
      <div className={d.acts}>
        {acts.map((a) => {
          const done = a.byState.done ?? 0, part = a.byState.partial ?? 0, todo = a.byState.todo ?? 0, beats = a.beats || 1;
          const dd = (100 * done) / beats, pp = (100 * part) / beats;
          return (
            <div key={a.id} title={`${a.label}: ${done} built, ${part} in progress, ${todo} to do`}>
              <i style={{ height: `${((100 * a.beats) / max).toFixed(1)}%` }}><b style={{ height: `${dd.toFixed(1)}%` }} /><u style={{ bottom: `${dd.toFixed(1)}%`, height: `${pp.toFixed(1)}%` }} /></i>
              <small>{a.label.replace('Prologue', 'Pro.').replace('Clock-Out', 'C-O').replace(/^Act one: .*/, 'Act 1')}</small>
              <small><b>{done}</b>/{a.beats}</small>
            </div>
          );
        })}
      </div>
    </>
  );
}

function breakdowns(s: RoomSummary, h: number): ReactNode | null {
  const m = s.area.metrics.filter((x) => x.breakdown && !['done', 'todo', 'partial'].some((k) => k in (x.breakdown ?? {})));
  if (!m.length) return null;
  const out: ReactNode[] = [];
  let used = 0;
  m.forEach((x, i) => {
    const b = x.breakdown ?? {}, keys = Object.keys(b), need = 20 + keys.length * 18 + (x.of ? 34 : 0);
    if (used + need > h && used) return;
    const max = Math.max(...keys.map((k) => b[k])) || 1;
    out.push(
      <div key={`h${i}`} className={d.h}><span>{x.label}</span><em>{x.of ? `${x.value} of ${x.of}` : String(x.value ?? '')}</em></div>,
      <div key={`b${i}`} className={d.bars}>
        {keys.map((k) => <div key={k}><span>{k.replace(/^act(\d)/, 'act $1')}</span><i><u style={{ width: `${((100 * b[k]) / max).toFixed(1)}%` }} /></i><b>{b[k]}</b></div>)}
      </div>,
    );
    if (x.of) out.push(<div key={`n${i}`} className={d.note}>The split covers {String(x.value)} of {x.of} and is not scaled up.</div>);
    used += need;
  });
  return <>{out}</>;
}

function items(s: RoomSummary, h: number): ReactNode | null {
  const list = (s.area.items ?? []).filter((i) => !i.image);
  if (!list.length) return null;
  const n = take(list, h);
  return <List head={['Entries', String(list.length)]} note={list.length > n ? `+${list.length - n} more` : undefined}
    rows={list.slice(0, n).map((i) => ({ k: i.name, v: `${ST_GLYPH[i.state]} ${ST_WORD[i.state]}`, s: i.state === 'done' ? 'p' : '' }))} />;
}

function measures(s: RoomSummary, h: number): ReactNode | null {
  const m = s.area.metrics.filter((x) => x.value !== undefined && !x.breakdown);
  if (!m.length) return null;
  const rows = rowsFor(h);
  const note = s.area.metrics[0]?.note ?? s.note;
  const show = (x: (typeof m)[number]) => (typeof x.value === 'number' ? (x.unit === 'USD' ? `$${Math.round(x.value).toLocaleString('en-US')}` : `${fmt(x.value)}${x.unit ? ` ${x.unit}` : ''}`) : String(x.value));
  return (
    <>
      <List head={['Measures', `${m.length} recorded`]} rows={m.slice(0, rows).map((x) => ({ k: x.label, v: show(x) }))} />
      {note && h > rows * 22 + 60 ? <div className={d.note}>{note}</div> : s.source && h > m.length * 22 + 60 ? <div className={d.note}>Source: {s.source}</div> : null}
    </>
  );
}

function Honest({ s }: { s: RoomSummary }) {
  const why = s.state === 'proposed' ? s.note || 'proposed area' : s.state === 'decision-only' ? decisionWords(s.area.decisions) : s.state === 'not-in-genre' ? 'Deliberately absent for this kind of game.' : 'Nothing measures it yet; the tooling is still to come.';
  const more = s.state === 'proposed' ? 'A proposal: nothing builds it yet.' : s.note || '';
  return (
    <div className={d.honest}>
      <span className={d.st}><Swatch state={s.state} />{s.honest.glyph} {s.honest.word}</span>
      <p>{sentence(why)}</p>
      {more && more !== why && <p className={d.why}>{sentence(more)}</p>}
      <p className={d.why}>No number and no bar until a source measures it.</p>
    </div>
  );
}

export function detailContent({ s, W, H, agent, img }: ContentCtx): RoomContent {
  const measured = s.state === 'measured' || s.state === 'partial';
  let lines = 0;
  let unit = s.money ? 'USD' : s.unit;
  if (s.value !== undefined) {
    const room = W - 20 - Math.min(s.label.length * 8, W * 0.55) - s.valueText.length * 15;
    if (unit.length * 6.6 > room) unit = unit.split(' ')[0];
    if (unit.length * 6.6 > room) unit = '';
  }
  const showSub = s.state !== 'partial' && !!s.sub && measured && (H > 150 || !s.images.length);
  if (s.state === 'partial' || showSub) lines++;
  const showFlags = (s.blocked > 0 || s.waiting > 0) && H > 170;
  if (showFlags) lines++;
  if (agent) lines++;
  const rail = roomRail(s);
  const bodyH = H - 9 - 26 - lines * 19 - 6 - (rail ? 12 : 0) - 8, bodyW = W - 20;
  const twoCol = bodyW >= 380;
  const cols: ReactNode[] = [];
  if (!measured) cols.push(<Honest s={s} />);
  else if (s.images.length) cols.push(<Thumbs s={s} w={twoCol && (s.steps || breakdowns(s, bodyH)) ? bodyW * 0.62 : bodyW} h={bodyH} img={img} />);
  else if (s.perAct) cols.push(<Acts s={s} />);
  else if (s.steps?.length) cols.push(<Steps s={s} h={bodyH} w={twoCol ? bodyW / 2 : bodyW} />);
  else if (s.tech) cols.push(<Tech s={s} h={bodyH} />);
  else { const x = breakdowns(s, bodyH) ?? items(s, bodyH) ?? measures(s, bodyH); if (x) cols.push(x); }
  if (twoCol && measured && cols.length) {
    let second: ReactNode | null = null;
    if (s.images.length && s.steps) second = <Steps s={s} h={bodyH} w={bodyW * 0.38} />;
    else if (s.steps && !s.images.length) second = breakdowns(s, bodyH) ?? measures(s, bodyH);
    else if (s.perAct) second = items(s, bodyH);
    if (second) cols.push(second);
  }
  if (s.state === 'partial' && !cols.length) { const x = measures(s, bodyH); if (x) cols.push(x); }
  if (measured && !cols.length) cols.push(<div className={d.honest}><p>{cap(s.sub || 'Measured.')}</p><p className={d.why}>Source: {s.source || 'the studio'}.</p></div>);
  const wideFirst = s.images.length > 0 && cols.length === 2;
  const text = (
    <>
      <span className={`${r.name} ${d.name}`} title={s.label} data-role="l0-room-name">{s.label}</span>
      {s.value !== undefined && <span className={`${r.fig} ${d.fig}`}><b>{s.valueText}</b>{unit && <em>{unit}</em>}</span>}
      {s.state === 'partial' && <span className={`${r.isnot} ${r.one}`}>{'\u25D0'} {s.isNot}</span>}
      {showSub && <span className={r.sub} style={{ WebkitLineClamp: 1 }}>{s.sub}{s.early ? ' \u00B7 early pipeline' : ''}</span>}
      {showFlags && <Flags s={s} />}
      {agent && <AgentLine a={agent} />}
    </>
  );
  const body = <>{cols.map((c, i) => <div key={i} data-wide={(wideFirst && i === 0) || undefined}>{c}</div>)}</>;
  return { text, body, badge: null, glyph: null, rail, nobody: false };
}
