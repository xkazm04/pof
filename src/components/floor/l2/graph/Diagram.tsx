'use client';

/**
 * The drawn graph: nodes and rules are real buttons over the lines, so the diagram is read and used with the keyboard
 * as well as the mouse. It is one Tab stop: the arrow keys go to the nearest node that way, Enter chooses it, Esc clears
 * the choice before it leaves the page, + - 0 zoom and dragging moves it. A chosen node or rule is shown in the reading
 * column, which is also where the keyboard opens a rule.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import type { GraphDoc } from '@/lib/floor/model/l2/graph';
import { Tooltip } from '@/components/ui/Tooltip';
import { focusNear, useFloorKeys } from '../../keys';
import { nearest, type Way } from './move';
import { buildScene, estimate, fitZoom, stepZoom, twoWay, type Measure, type Scene } from './scene';
import type { DrawnLink } from './links';
import type { Tip } from './layout';
import s from './graph.module.css';

export type Pick = { node: string } | { edge: string } | null;
/** What a chosen check says of each link it names, by link id. */
export type Marks = ReadonlyMap<string, { say: string; grave: boolean }>;

export interface DiagramProps {
  doc: GraphDoc;
  pick: Pick;
  onPick: (p: Pick) => void;
  /** Nodes a check complains about. */
  warn?: ReadonlySet<string>;
  marks?: Marks;
  /** Play-through: where it stands and the ways it came. */
  now?: string;
  been?: ReadonlySet<string>;
  /** What stands left of the zoom buttons: the view switch and where the diagram comes from. */
  bar: ReactNode;
  /** Called when the drawing is only readable whole with the reading column out of the way. */
  onCramped?: () => void;
  /** Keep the drawing as it stands while the stage gets narrower (the reading column opens over a wide drawing). */
  hold?: boolean;
  /** Something the drawing does not show is chosen (a check): Esc takes it out before it leaves the page. */
  chosenElsewhere?: boolean;
}

/** What the reading column gives back, and what the checks on one line take instead. */
const SIDE = 360; const STRIP = 38;

const useIsoLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** The stage's size and a measure in the stage's own font (an estimate until the font is there). */
function useStage(hold?: boolean) {
  const held = useRef(hold);
  useIsoLayout(() => { held.current = hold; }, [hold]);
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 1040, h: 560 });
  const [measure, setMeasure] = useState<{ fn: Measure } | null>(() => (typeof ResizeObserver === 'undefined' ? { fn: estimate } : null));
  useIsoLayout(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => { if (el.clientWidth && el.clientHeight) setSize((p) => ((p.w === el.clientWidth && p.h === el.clientHeight) || (held.current && el.clientWidth < p.w) ? p : { w: el.clientWidth, h: el.clientHeight })); };
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    let live = true;
    const el = ref.current?.querySelector('[data-font]');
    if (typeof ResizeObserver === 'undefined' || !el) return;
    const pen = document.createElement('canvas').getContext('2d');
    const read = () => {
      const { fontFamily: family, letterSpacing } = getComputedStyle(el);
      const spacing = letterSpacing === 'normal' ? '0px' : letterSpacing;
      const known = new Map<string, number>();
      const fn: Measure = (t, px, weight) => {
        if (!pen) return estimate(t, px, weight);
        const key = `${px}|${weight}|${t}`;
        let w = known.get(key);
        if (w === undefined) { pen.font = `${weight} ${px}px ${family}`; pen.letterSpacing = spacing; w = pen.measureText(t).width * 1.015; known.set(key, w); }
        return w;
      };
      document.fonts.ready.then(() => { if (live) setMeasure({ fn }); });
    };
    // Its first call comes on observing, the next ones whenever the words take another width: another font.
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => { live = false; ro.disconnect(); };
  }, []);
  return { ref, size, measure: measure?.fn };
}

const tip = (t: Tip) => {
  const px = -t.dy; const py = t.dx;
  return `${t.x},${t.y} ${t.x - t.dx * 10 + px * 5},${t.y - t.dy * 10 + py * 5} ${t.x - t.dx * 10 - px * 5},${t.y - t.dy * 10 - py * 5}`;
};

export default function Diagram({ doc, pick, onPick, warn, marks, now, been, bar, onCramped, hold, chosenElsewhere }: DiagramProps) {
  const { ref, size, measure } = useStage(hold);
  const scene = useMemo(() => (measure ? buildScene(doc, { w: size.w - 4, h: size.h - 4 }, measure) : null), [doc, size, measure]);
  const [own, setOwn] = useState<number | null>(null);
  const zoom = own ?? fitZoom(scene?.fit ?? 1);

  // The one node Tab lands on: the last one visited, unless another was chosen since; else where the graph starts.
  const nodeOn = pick && 'node' in pick ? pick.node : undefined;
  const [last, setLast] = useState<{ id?: string; pick?: string }>({});
  const boxes = scene?.drawing.nodes;
  const stop = [nodeOn !== last.pick ? nodeOn : undefined, last.id, now, doc.entry, ...doc.nodes.map((n) => n.id)].find((id) => id !== undefined && boxes?.[id]);
  const visit = useCallback((id: string) => setLast({ id, pick: nodeOn }), [nodeOn]);
  const go = (id: string | undefined) => { if (id !== undefined) ref.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`)?.focus(); };
  const arrow = (way: Way) => {
    if (!boxes || !focusNear(ref.current)) return undefined;
    return () => {
      const on = document.activeElement;
      if (!(on instanceof HTMLElement) || !ref.current?.contains(on) || on === ref.current) { go(stop); return; }
      const id = on.dataset.node, tag = on.closest<HTMLElement>('[data-for]')?.dataset.for;
      const from = id !== undefined ? boxes[id] : tag !== undefined ? scene?.drawing.links[tag]?.label : undefined;
      go(from ? nearest(from, boxes, way, id) ?? undefined : stop);
    };
  };
  useFloorKeys({ scopes: ['map', 'room', 'item'], surfaces: { item: 'diagram' } }, {
    'diagram.zoomIn': () => setOwn(stepZoom(zoom, 1)),
    'diagram.zoomOut': () => setOwn(stepZoom(zoom, -1)),
    'diagram.fit': () => setOwn(null),
    get 'diagram.up'() { return arrow('up'); },
    get 'diagram.down'() { return arrow('down'); },
    get 'diagram.left'() { return arrow('left'); },
    get 'diagram.right'() { return arrow('right'); },
    get 'diagram.select'() { return stop !== undefined && ref.current?.contains(document.activeElement) ? () => { go(stop); onPick({ node: stop }); } : undefined; },
    get 'diagram.clear'() {
      if (!pick && !chosenElsewhere) return undefined;
      if (!pick) return () => onPick(null);
      const back = 'node' in pick ? pick.node : doc.edges.find((e) => e.id === pick.edge)?.from;
      // What was read closes with its buttons: focus goes to the node it was about, never to nothing.
      return () => { onPick(null); if (!ref.current?.contains(document.activeElement)) go(back); };
    },
  });

  // Dragging the paper moves it; a press on a node or a rule stays a click.
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as Element).closest('button')) return;
    drag.current = { x: e.clientX, y: e.clientY, left: e.currentTarget.scrollLeft, top: e.currentTarget.scrollTop };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (d) { e.currentTarget.scrollLeft = d.left - (e.clientX - d.x); e.currentTarget.scrollTop = d.top - (e.clientY - d.y); }
  };
  const up = () => { drag.current = null; };

  // Not readable whole beside the reading column, but whole without it.
  const cramped = useMemo(() => !!scene && !!measure && scene.fit < 0.9 && buildScene(doc, { w: size.w + SIDE, h: size.h - STRIP }, measure).fit >= 0.91, [scene, measure, doc, size]);
  useIsoLayout(() => { if (cramped) onCramped?.(); }, [cramped, onCramped]);

  // What is chosen, or where the play-through stands, stays in view: also when the reading column opens beside a wide
  // drawing, which narrows the viewport after the choice was made.
  const edgeOn = pick && 'edge' in pick ? pick.edge : undefined;
  const at = now ?? nodeOn;
  useEffect(() => {
    const el = ref.current;
    if (!el || (!at && !edgeOn) || typeof CSS === 'undefined' || !('escape' in CSS)) return;
    const target = at ? `[data-node="${CSS.escape(at)}"]` : `[data-edge="${CSS.escape(edgeOn ?? '')}"]`;
    const show = () => el.querySelector(target)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    show();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(show);
    ro.observe(el);
    return () => ro.disconnect();
  }, [at, edgeOn, ref, scene, zoom]);

  return (
    <>
    <div className={s.bar}>
      {bar}
      <div className={s.zoom} role="group" aria-label="Zoom">
        <Tooltip content="Zoom out (-)"><button type="button" disabled={stepZoom(zoom, -1) === zoom} onClick={() => setOwn(stepZoom(zoom, -1))} aria-label="Zoom out">{'\u2212'}</button></Tooltip>
        <Tooltip content="Fit (0)"><button type="button" onClick={() => setOwn(null)} aria-label="Fit the diagram">Fit</button></Tooltip>
        <Tooltip content="Zoom in (+)"><button type="button" disabled={stepZoom(zoom, 1) === zoom} onClick={() => setOwn(stepZoom(zoom, 1))} aria-label="Zoom in">+</button></Tooltip>
      </div>
    </div>
    <div className={s.stage}>
      <div
        ref={ref} className={s.viewport} tabIndex={-1} role="region" data-testid="graph-viewport" data-zoom={zoom} data-dir={scene?.dir}
        aria-label={`Diagram: ${doc.nodes.length} ${doc.words.nodes}, ${doc.edges.length} ${doc.words.edges}. Arrow keys go from one to the next, Enter reads it in full, plus and minus zoom. The same is readable under As text.`}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      >
        <span className={s.font} data-font="" aria-hidden="true">Hamburgefonstiv 0123</span>
        {scene ? <Sheet doc={doc} scene={scene} zoom={zoom} pick={pick} onPick={onPick} warn={warn} marks={marks} now={now} been={been} stop={stop} onVisit={visit} /> : null}
      </div>
    </div>
    </>
  );
}

/** The sign a marked link carries, with its words for a reader who does not see it. */
export function Sign({ m }: { m: { say: string; grave: boolean } }) {
  return <i className={s.sign} data-mark={m.grave ? 'grave' : 'light'} role="img" aria-label={m.say}>{m.grave ? '!' : '\u2013'}</i>;
}

function FoldedSign({ say, grave, n }: { say: string; grave: boolean; n: number }) {
  const words = `${n} of the ways here: ${say.charAt(0).toLowerCase()}${say.slice(1)}`;
  return <i className={s.sign} data-folded="" data-mark={grave ? 'grave' : 'light'} role="img" aria-label={words}>{grave ? '!' : '\u2013'} {n}</i>;
}

function Sheet({ doc, scene, zoom, pick, onPick, warn, marks, now, been, stop, onVisit }: Omit<DiagramProps, 'bar'> & { scene: Scene; zoom: number; stop?: string; onVisit: (id: string) => void }) {
  const { drawing, links, text } = scene;
  const nodeOn = pick && 'node' in pick ? pick.node : undefined;
  const edgeOn = pick && 'edge' in pick ? pick.edge : undefined;
  const focus = nodeOn ?? now;
  const stateOf = (l: DrawnLink) => ({
    on: l.rows.some((r) => r.edge.id === edgeOn || been?.has(r.edge.id)) || undefined,
    near: (!!focus && (l.a === focus || l.b === focus)) || undefined,
  });

  /** Links drawn as "From any state" have no line of their own: the node they lead to carries their sign and number. */
  const foldedMarks = (id: string) => {
    const by = new Map<string, { say: string; grave: boolean; n: number }>();
    for (const e of scene.any.get(id)?.edges ?? []) { const m = marks?.get(e.id); if (m) by.set(m.say, { ...m, n: (by.get(m.say)?.n ?? 0) + 1 }); }
    return [...by.values()];
  };
  const markOf = (l: DrawnLink) => { const m = l.rows.flatMap((r) => marks?.get(r.edge.id) ?? []); return m.length ? (m.some((x) => x.grave) ? 'grave' : 'light') : undefined; };

  return (
    <div className={s.sheet} data-marking={marks ? '' : undefined} style={{ width: drawing.w * zoom, height: drawing.h * zoom }}>
      <div className={s.scaled} style={{ width: drawing.w, height: drawing.h, transform: `scale(${zoom})` }}>
        {Object.entries(drawing.bands ?? {}).map(([key, r]) => <div key={key} className={s.band} style={{ left: r.x, top: r.y, width: r.w, height: r.h }}><b>{key}</b></div>)}
        <svg className={s.lines} width={drawing.w} height={drawing.h} aria-hidden="true">
          {links.map((l) => {
            const d = drawing.links[l.id];
            if (!d) return null;
            const st = stateOf(l);
            const mark = markOf(l);
            const kind = l.influence ? 'influence' : l.rows.every((r) => r.edge.kind === 'back') ? 'back' : 'go';
            return (
              <g key={l.id} data-link={l.id}>
                <path className={s.line} d={d.path} data-kind={kind} data-on={st.on} data-near={st.near} data-mark={mark} />
                {l.rows.some((r) => r.toward === 'b') ? <polygon className={s.tip} points={tip(d.end)} data-on={st.on} data-near={st.near} data-mark={mark} /> : null}
                {l.rows.some((r) => r.toward === 'a') ? <polygon className={s.tip} points={tip(d.start)} data-on={st.on} data-near={st.near} data-mark={mark} /> : null}
              </g>
            );
          })}
        </svg>
        {doc.nodes.map((n) => {
          const r = drawing.nodes[n.id]; const t = text.get(n.id);
          if (!r || !t) return null;
          return (
            <button
              key={n.id} type="button" className={s.node} style={{ left: r.x, top: r.y, width: r.w, height: r.h }} data-node={n.id} data-role={n.role}
              data-here={n.here || undefined} data-player={n.player || undefined} data-now={now === n.id || undefined} data-warn={warn?.has(n.id) || undefined}
              tabIndex={n.id === stop ? 0 : -1} onFocus={() => onVisit(n.id)} aria-pressed={nodeOn === n.id} onClick={() => onPick(nodeOn === n.id ? null : { node: n.id })}
            >
              {t.kick ? <span className={s.kick}>{t.kick}</span> : null}
              {t.any.map((rule) => <span key={rule} className={s.kick} data-any="">{rule}</span>)}
              {foldedMarks(n.id).map((x) => <FoldedSign key={x.say} {...x} />)}
              <b>{t.title}</b>
              {t.body ? <small>{t.body}</small> : null}
              {t.loops.map((x) => <small key={x}>{x}</small>)}
            </button>
          );
        })}
        {links.map((l) => {
          const d = drawing.links[l.id]; const r = d?.label;
          if (!r) return null;
          const a = drawing.nodes[l.a]; const b = drawing.nodes[l.b];
          const ahead = scene.dir === 'down' ? b.y > a.y : b.x > a.x;
          const arrows = scene.dir === 'down' ? ['\u2193', '\u2191'] : ['\u2192', '\u2190'];
          const both = twoWay(l);
          return (
            <div key={l.id} className={s.tag} data-for={l.id} style={{ left: r.x, top: r.y, width: r.w, height: r.h }}>
              {l.rows.filter((x) => x.edge.label).map((x) => { const m = marks?.get(x.edge.id); return (
                <button key={x.edge.id} type="button" tabIndex={-1} className={s.rule} data-edge={x.edge.id} data-mark={m ? (m.grave ? 'grave' : 'light') : undefined} data-kind={x.edge.kind} data-arrow={both || undefined} aria-pressed={edgeOn === x.edge.id} onClick={() => onPick(edgeOn === x.edge.id ? null : { edge: x.edge.id })}>
                  {both ? <i aria-hidden="true">{arrows[(x.toward === 'b') === ahead ? 0 : 1]}</i> : null}
                  <span>{x.edge.label}</span>
                  {m ? <Sign m={m} /> : null}
                </button>
              ); })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
