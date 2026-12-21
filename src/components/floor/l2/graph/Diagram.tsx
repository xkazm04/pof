'use client';

/**
 * The drawn graph: nodes and rules are real buttons over the lines, so the diagram is read and used with the keyboard
 * as well as the mouse (Tab walks it in reading order, arrow keys and dragging move it, + - 0 zoom). Clicking a node
 * or a rule chooses it; the page shows it in the reading column.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import type { GraphDoc } from '@/lib/floor/model/l2/graph';
import { useFloorKeys } from '../../keys';
import { buildScene, estimate, fitZoom, stepZoom, twoWay, type Measure, type Scene } from './scene';
import type { DrawnLink } from './links';
import type { Tip } from './layout';
import s from './graph.module.css';

export type Pick = { node: string } | { edge: string } | null;

export interface DiagramProps {
  doc: GraphDoc;
  pick: Pick;
  onPick: (p: Pick) => void;
  /** Nodes a check complains about. */
  warn?: ReadonlySet<string>;
  /** Play-through: where it stands and the ways it came. */
  now?: string;
  been?: ReadonlySet<string>;
  /** What stands left of the zoom buttons: the view switch and where the diagram comes from. */
  bar: ReactNode;
  /** Called when the drawing is only readable whole with the reading column out of the way. */
  onCramped?: () => void;
  /** Keep the drawing as it stands while the stage gets narrower (the reading column opens over a wide drawing). */
  hold?: boolean;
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

export default function Diagram({ doc, pick, onPick, warn, now, been, bar, onCramped, hold }: DiagramProps) {
  const { ref, size, measure } = useStage(hold);
  const scene = useMemo(() => (measure ? buildScene(doc, { w: size.w - 4, h: size.h - 4 }, measure) : null), [doc, size, measure]);
  const [own, setOwn] = useState<number | null>(null);
  const zoom = own ?? fitZoom(scene?.fit ?? 1);
  useFloorKeys({ scopes: ['map', 'room', 'item'], surfaces: { item: 'questmap' } }, {
    'questmap.zoomIn': () => setOwn(stepZoom(zoom, 1)),
    'questmap.zoomOut': () => setOwn(stepZoom(zoom, -1)),
    'questmap.fit': () => setOwn(null),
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

  // The play-through keeps the line it stands on in view.
  const show = useCallback((id: string) => ref.current?.querySelector(`[data-node="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }), [ref]);
  const at = now ?? (pick && 'node' in pick ? pick.node : undefined);
  useEffect(() => { if (at && typeof CSS !== 'undefined' && 'escape' in CSS) show(at); }, [at, show, size]);

  return (
    <>
    <div className={s.bar}>
      {bar}
      <div className={s.zoom} role="group" aria-label="Zoom">
        <button type="button" onClick={() => setOwn(stepZoom(zoom, -1))} aria-label="Zoom out" title="Zoom out (-)">{'\u2212'}</button>
        <button type="button" onClick={() => setOwn(null)} aria-label="Fit the diagram" title="Fit (0)">Fit</button>
        <button type="button" onClick={() => setOwn(stepZoom(zoom, 1))} aria-label="Zoom in" title="Zoom in (+)">+</button>
      </div>
    </div>
    <div className={s.stage}>
      <div
        ref={ref} className={s.viewport} tabIndex={0} role="region" data-testid="graph-viewport" data-zoom={zoom} data-dir={scene?.dir}
        aria-label={`Diagram: ${doc.nodes.length} ${doc.words.nodes}. Arrow keys move it, plus and minus zoom. The same is readable under As text.`}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      >
        <span className={s.font} data-font="" aria-hidden="true">Hamburgefonstiv 0123</span>
        {scene ? <Sheet doc={doc} scene={scene} zoom={zoom} pick={pick} onPick={onPick} warn={warn} now={now} been={been} /> : null}
      </div>
    </div>
    </>
  );
}

function Sheet({ doc, scene, zoom, pick, onPick, warn, now, been }: Omit<DiagramProps, 'bar'> & { scene: Scene; zoom: number }) {
  const { drawing, links, text } = scene;
  const nodeOn = pick && 'node' in pick ? pick.node : undefined;
  const edgeOn = pick && 'edge' in pick ? pick.edge : undefined;
  const focus = nodeOn ?? now;
  const stateOf = (l: DrawnLink) => ({
    on: l.rows.some((r) => r.edge.id === edgeOn || been?.has(r.edge.id)) || undefined,
    near: (!!focus && (l.a === focus || l.b === focus)) || undefined,
  });

  return (
    <div className={s.sheet} style={{ width: drawing.w * zoom, height: drawing.h * zoom }}>
      <div className={s.scaled} style={{ width: drawing.w, height: drawing.h, transform: `scale(${zoom})` }}>
        {Object.entries(drawing.bands ?? {}).map(([key, r]) => <div key={key} className={s.band} style={{ left: r.x, top: r.y, width: r.w, height: r.h }}><b>{key}</b></div>)}
        <svg className={s.lines} width={drawing.w} height={drawing.h} aria-hidden="true">
          {links.map((l) => {
            const d = drawing.links[l.id];
            if (!d) return null;
            const st = stateOf(l);
            const kind = l.influence ? 'influence' : l.rows.every((r) => r.edge.kind === 'back') ? 'back' : 'go';
            return (
              <g key={l.id} data-link={l.id}>
                <path className={s.line} d={d.path} data-kind={kind} data-on={st.on} data-near={st.near} />
                {l.rows.some((r) => r.toward === 'b') ? <polygon className={s.tip} points={tip(d.end)} data-on={st.on} data-near={st.near} /> : null}
                {l.rows.some((r) => r.toward === 'a') ? <polygon className={s.tip} points={tip(d.start)} data-on={st.on} data-near={st.near} /> : null}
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
              aria-pressed={nodeOn === n.id} onClick={() => onPick(nodeOn === n.id ? null : { node: n.id })}
            >
              {t.kick ? <span className={s.kick}>{t.kick}</span> : null}
              {t.any ? <span className={s.kick} data-any="">{t.any}</span> : null}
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
              {l.rows.filter((x) => x.edge.label).map((x) => (
                <button key={x.edge.id} type="button" className={s.rule} data-kind={x.edge.kind} data-arrow={both || undefined} aria-pressed={edgeOn === x.edge.id} onClick={() => onPick(edgeOn === x.edge.id ? null : { edge: x.edge.id })}>
                  {both ? <i aria-hidden="true">{arrows[(x.toward === 'b') === ahead ? 0 : 1]}</i> : null}
                  <span>{x.edge.label}</span>
                </button>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
