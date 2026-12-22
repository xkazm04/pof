'use client';

/**
 * One dial: the whole game as a single instrument. Each room is a ray, each mark on it one thing, lit when finished; so
 * every game has its own silhouette. The dial can be turned to answer a different question, and the centre reads out
 * whatever is pointed at, down to one thing's own picture.
 */
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { GameImg } from '@/components/floor/plan/pictures';
import { queueOf, type Entry } from '@/components/floor/hall/docket';
import { askOf } from '@/components/floor/shell/needsYou';
import { Games, type ViewProps } from '../FloorNext';
import { cellsOf, figureOf, list, nameOf, partsOf, shareOf, waitingByRoom, wrongOf } from '../reading';
import { HALF, R0, RIM, STEP, fold, partPath, spread, tags, wings } from './geometry';
import n from './dial.module.css';

type Order = 'place' | 'far' | 'you' | 'wrong';
const WORD = { done: 'finished', part: 'begun', bad: 'did not pass', miss: 'target missed', todo: 'missing', unknown: 'not looked at' } as const;
const GROUPS = ['story', 'core', 'assets', 'equipment', 'gameplay'];
const deg = (a: number) => (a * 180) / Math.PI;

export function Dial({ game, games }: ViewProps) {
  const [order, setOrder] = useState<Order>('place');
  const [room, setRoom] = useState<string | null>(null);
  const [part, setPart] = useState<number | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const stage = useRef<HTMLDivElement>(null);
  const { docket, model } = game;
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const waits = useMemo(() => (docket ? waitingByRoom(docket) : new Map<string, Entry[]>()), [docket]);
  const queue = useMemo(() => (docket ? queueOf(docket, new Set()) : []), [docket]);
  const rays = useMemo(() => {
    const rank = (g: string) => { const i = GROUPS.indexOf(g); return i < 0 ? 9 : i; };
    return model.sums.filter((s) => s.state !== 'not-in-genre').map((s) => { const cells = cellsOf(game, s); return { s, cells, ...fold(cells), waits: waits.get(s.id)?.length ?? 0, wrong: wrongOf(s) }; })
      .sort((a, b) => rank(a.s.group) - rank(b.s.group));
  }, [game, model, waits]);
  const sorted = useMemo(() => {
    if (order === 'place') return rays;
    const by = { far: (r: (typeof rays)[number]) => (partsOf(r.s) ? shareOf(r.s) + 0.0001 * partsOf(r.s) : -1), you: (r: (typeof rays)[number]) => r.waits, wrong: (r: (typeof rays)[number]) => r.wrong }[order];
    return [...rays].sort((a, b) => by(b) - by(a));
  }, [rays, order]);
  const { spots, half } = useMemo(() => spread(sorted.map((r) => ({ id: r.s.id, group: r.s.group })), order === 'place'), [sorted, order]);
  const scale = size.h ? Math.min((size.h - 8) / (HALF * 2), (size.w - 520) / (HALF * 2)) : 0;
  const line = Math.min(31, (size.h - 6) / Math.ceil(rays.length / 2 + 2));
  const names = useMemo(() => tags(spots.map((s) => ({ ...s })), size.h / (scale || 1), line / (scale || 1)), [spots, size.h, scale, line]);
  const angle = new Map(spots.map((s) => [s.id, s.angle]));
  const top = [...waits.values()].reduce((m, w) => Math.max(m, w.length), 1);

  const ray = rays.find((r) => r.s.id === room);
  const cell = ray && part !== null && ray.per === 1 ? ray.cells[part] : undefined;
  const counted = rays.filter((r) => partsOf(r.s) > 0 && !r.s.shared), full = counted.filter((r) => shareOf(r.s) === 1);
  const shared = rays.filter((r) => r.s.shared).length, bad = rays.filter((r) => r.wrong > 0);
  const said = shared > rays.length / 2 ? `${shared} of ${rays.length} rooms show the common catalogs, not this game’s own work.`
    : order === 'you' ? (queue.length ? `${queue.length} answers from you. ${nameOf(sorted[0].s)} waits on the most.` : 'Nothing waits for you.')
      : order === 'wrong' ? `${bad.length} ${bad.length === 1 ? 'room has' : 'rooms have'} work that did not pass.`
        : full.length === 0 ? 'No room is finished yet.' : full.length < 4 ? `${list(full.map((r) => nameOf(r.s)))} ${full.length === 1 ? 'is' : 'are'} finished.` : `${full.length} rooms are finished.`;
  const point = (id: string | null, p: number | null = null) => { setRoom(id); setPart(p); };
  const pickPart = (x: number, y: number) => { const r = Math.hypot(x, y); return Math.floor((r - R0) / STEP); };
  const X = RIM + 40;
  const orders: [Order, string][] = [['place', 'In its place'], ['far', 'Most finished first'], ['you', 'Waiting for you'], ...(bad.length ? [['wrong', 'Did not pass'] as [Order, string]] : [])];

  return (
    <div className={n.page} data-game={game.id} data-order={order}>
      <header className={n.top}>
        <Games games={games} className={n.games} />
        <div className={n.orders} role="group" aria-label="Turn the dial">{orders.map(([id, label]) => <button key={id} type="button" aria-pressed={order === id} onClick={() => setOrder(id)}>{label}</button>)}</div>
      </header>
      <div ref={stage} className={n.stage} onPointerLeave={() => point(null)}>
        {scale > 0 && (
          <div className={n.dial} style={{ '--k': scale } as CSSProperties}>
            <svg viewBox={`${-HALF - 40} ${-HALF} ${HALF * 2 + 80} ${HALF * 2}`} style={{ width: (HALF * 2 + 80) * scale, height: HALF * 2 * scale }} aria-hidden="true">
              {order === 'place' && wings(spots, (id) => rays.find((r) => r.s.id === id)!.s.group, half).map((w) => (
                <g key={w.group}><path className={n.hub} d={w.arc} /><path id={`wing-${w.group}`} d={w.along} fill="none" /><text className={n.wing} fontSize={Math.max(12, 12.5 * scale) / scale}><textPath href={`#wing-${w.group}`} startOffset="50%">{model.info.get(w.group)?.label ?? w.group}</textPath></text></g>
              ))}
              {names.map((t) => {
                const s = t.side === 'r' ? 1 : -1, r = RIM + (order === 'you' ? 26 : 12), x = Math.sin(t.angle) * r, y = -Math.cos(t.angle) * r;
                const len = rays.find((q) => q.s.id === t.id)!.marks.length;
                const x0 = Math.sin(t.angle) * (R0 + len * STEP + 4), y0 = -Math.cos(t.angle) * (R0 + len * STEP + 4);
                return <path key={`${order}-${t.id}`} className={n.lead} data-on={room === t.id || undefined} d={`M${x0} ${y0}L${x} ${y}L${s * Math.max(Math.abs(x), X - 14)} ${t.y}L${s * X} ${t.y}`} />;
              })}
              {rays.map((r) => (
                <g key={r.s.id} className={n.ray} data-on={room === r.s.id || undefined} data-off={(room && room !== r.s.id) || undefined} style={{ transform: `rotate(${deg(angle.get(r.s.id) ?? 0)}deg)` }}
                  onPointerMove={(e) => { const m = (e.currentTarget.ownerSVGElement as SVGSVGElement).getScreenCTM(); if (!m) return; const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()); const i = pickPart(p.x, p.y); point(r.s.id, i >= 0 && i < r.marks.length ? i : null); }}
                  onClick={() => { window.location.href = game.roomHref(r.s.id); }}>
                  <path className={n.hit} d={partPath(0, half, STEP * 23)} />
                  {r.marks.map((c, i) => <path key={i} d={partPath(i, half)} data-l={c.lamp} data-at={(room === r.s.id && part === i && r.per === 1) || undefined} style={{ '--i': i } as CSSProperties} />)}
                  {!r.marks.length && <path className={n.none} d={`M0 ${-R0}V${-R0 - STEP * (r.s.state === 'no-source' ? 1 : 5)}`} />}
                  {r.waits > 0 && <path className={n.wait} d={partPath(24, Math.min(half, (half * (0.25 + 0.75 * Math.sqrt(r.waits / top)))), order === 'you' ? 6 + 16 * (r.waits / top) : 4)} />}
                </g>
              ))}
            </svg>
            <div className={n.core} data-pic={cell?.image ? true : undefined}>
              {ray ? (
                <>
                  {cell?.image && <GameImg key={cell.image} src={game.pic(cell.image, 190)} alt="" loading="eager" />}
                  <strong>{cell?.name ?? nameOf(ray.s)}</strong>
                  <span>{cell?.name ? WORD[cell.lamp] : figureOf(ray.s)}</span>
                  {!cell?.name && ray.waits > 0 && <span>{ray.waits} {ray.waits === 1 ? 'waits' : 'wait'} for you</span>}
                  {!cell?.name && ray.wrong > 0 && <span>{ray.wrong} did not pass</span>}
                  {!cell?.name && ray.per > 1 && <small>one mark is {ray.per}</small>}
                </>
              ) : <h1>{said}</h1>}
            </div>
            <ul className={n.names}>
              {names.map((t) => { const r = rays.find((q) => q.s.id === t.id)!; return <li key={t.id} data-side={t.side} style={{ transform: `translate(${(t.side === 'r' ? X + 8 : -X - 8) * scale}px,${t.y * scale}px)` }}><a href={game.roomHref(t.id)} data-on={room === t.id || undefined} data-off={(room && room !== t.id) || undefined} data-none={!r.marks.length || undefined} onPointerEnter={() => point(t.id)} onFocus={() => point(t.id)} onBlur={() => point(null)}><b>{nameOf(r.s)}</b><span>{order === 'you' ? (r.waits ? `${r.waits} for you` : '') : order === 'wrong' ? (r.wrong ? `${r.wrong} of ${partsOf(r.s)}` : '') : figureOf(r.s)}</span></a></li>; })}
            </ul>
          </div>
        )}
      </div>
      <footer className={n.foot}>
      {queue[0] ? <a className={n.slip} href={game.entryHref(queue[0])}><b>{queue.length} {queue.length === 1 ? 'answer' : 'answers'} from you</b><span>{askOf(queue[0])}</span></a> : <span />}
      <p className={n.key}><i data-l="done" />finished<i data-l="part" />begun<i data-l="todo" />missing{bad.length > 0 && <><i data-l="bad" />did not pass</>}<i data-l="wait" />waiting for you</p>
      </footer>
    </div>
  );
}
