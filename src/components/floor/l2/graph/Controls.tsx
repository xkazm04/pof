'use client';

/** An input scheme on the thing in the player's hands: a drawn pad with every binding called out, or a keyboard and mouse. */
import { useEffect, useRef, useState } from 'react';
import type { GraphControls } from '@/lib/floor/model/l2/graph';
import { BOARD, CAPS, MOUSE, PAD, PAD_SPOTS } from './controlSpots';
import c from './controls.module.css';
import s from './graph.module.css';

type Layer = GraphControls['layers'][number];
interface DrawProps { layer: Layer; on: string | null; onPick: (action: string | null) => void }

/** The room the drawing has, as one scale for all of it. */
function useScale(w: number, h: number, floor: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setScale(Math.max(floor, Math.min(1.6, Math.min((el.clientWidth - 2) / w, (el.clientHeight - 2) / h)))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [w, h, floor]);
  return { ref, scale };
}

interface Bound { name: string; shown: string; /** Every action on this control; more than one is a clash, and the drawing names them all. */ actions: string[] }

function byControl(layer: Layer): Map<string, Bound> {
  const at = new Map<string, Bound>();
  for (const b of layer.bindings) for (const k of b.controls) {
    const has = at.get(k);
    if (!has) at.set(k, { name: b.name, shown: b.shown, actions: [b.action] });
    else if (!has.actions.includes(b.action)) at.set(k, { ...has, name: `${has.name} / ${b.name}`, actions: [...has.actions, b.action] });
  }
  return at;
}
const lights = (b: Bound | undefined, on: string | null): boolean => !!b && on !== null && b.actions.includes(on);

const PITCH = 52; const TOP = 16; const CALL = 236;

function Pad({ layer, on, onPick }: DrawProps) {
  const { ref, scale } = useScale(PAD.w, PAD.h, 0.925);
  const at = byControl(layer);
  const flag = (k: string) => ({ 'data-bound': at.has(k) || undefined, 'data-on': lights(at.get(k), on) || undefined });
  const calls = (['left', 'right'] as const).flatMap((side) => {
    const rows = [...at].flatMap(([k, b]) => (PAD_SPOTS[k]?.side === side ? [{ k, b, spot: PAD_SPOTS[k] }] : [])).sort((x, y) => x.spot.order - y.spot.order);
    // Few bindings stay level with their button; a full column spreads over the whole height.
    let y = -Infinity;
    return rows.map((r, i) => {
      const full = rows.length > 6;
      y = full ? TOP + i * PITCH + ((10 - rows.length) * PITCH) / 2 : Math.max(y + PITCH, r.spot.y - 22);
      return { ...r, side, y };
    });
  });
  return (
    <div ref={ref} className={c.wrap} data-testid="graph-pad">
      <div className={c.sheet} style={{ width: PAD.w * scale, height: PAD.h * scale }}>
        <div className={c.scaled} style={{ height: PAD.h, transform: `scale(${scale})` }}>
          <svg className={c.pad} width={PAD.w} height={PAD.h} aria-hidden="true">
            {([['LeftTriggerAxis', 372], ['RightTriggerAxis', 604]] as const).map(([k, x]) => <path key={k} className={c.part} {...flag(k)} d={`M${x} 100V74q0-16 16-16h32q16 0 16 16v26z`} />)}
            {([['LeftShoulder', 362], ['RightShoulder', 594]] as const).map(([k, x]) => <rect key={k} className={c.part} {...flag(k)} x={x} y={106} width={84} height={24} rx={10} />)}
            <path className={c.shell} d="M400 140h240c48 0 80 30 94 88l34 150c12 58-4 100-42 100-30 0-48-22-66-50l-14-22c-6-9-14-12-26-12H420c-12 0-20 3-26 12l-14 22c-18 28-36 50-66 50-38 0-54-42-42-100l34-150c14-58 46-88 94-88z" />
            <rect className={c.part} x={498} y={214} width={44} height={14} rx={7} />
            {['Left2D', 'RightX'].map((k) => { const p = PAD_SPOTS[k]; const both = k === 'RightX' ? { 'data-bound': at.has('RightX') || at.has('RightY') || undefined, 'data-on': lights(at.get('RightX'), on) || lights(at.get('RightY'), on) || undefined } : flag(k); return <circle key={k} className={c.part} {...both} cx={p.x} cy={p.y} r={p.r} />; })}
            {['LeftThumbstick', 'RightThumbstick', 'Special_Left', 'Special_Right', 'FaceButton_Top', 'FaceButton_Left', 'FaceButton_Right', 'FaceButton_Bottom'].map((k) => { const p = PAD_SPOTS[k]; return <circle key={k} className={c.part} {...flag(k)} cx={p.x} cy={p.y} r={p.r} />; })}
            {['DPad_Up', 'DPad_Left', 'DPad_Right', 'DPad_Down'].map((k) => { const p = PAD_SPOTS[k]; return <rect key={k} className={c.part} {...flag(k)} x={p.x - 12} y={p.y - 12} width={24} height={24} rx={4} />; })}
            {calls.map(({ k, b, spot, side, y }) => {
              const x0 = side === 'left' ? 8 + CALL : PAD.w - 8 - CALL; const dir = side === 'left' ? 1 : -1;
              const reach = spot.r || 42;
              return <path key={k} className={c.lead} data-on={lights(b, on) || undefined} d={`M${x0} ${y + 22}h${dir * 14}L${spot.x - dir * reach} ${spot.y}`} />;
            })}
          </svg>
          {calls.map(({ k, b, side, y }) => (
            <button key={k} type="button" className={c.call} style={{ top: y, ...(side === 'left' ? { left: 8 } : { right: 8 }) }} aria-pressed={lights(b, on)} onClick={() => onPick(lights(b, on) ? null : b.actions[0])}>
              <b title={b.name}>{b.name}</b><span title={b.shown}>{b.shown}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function Board({ layer, on, onPick }: DrawProps) {
  const { ref, scale } = useScale(BOARD.w, BOARD.h, 1);
  const at = byControl(layer);
  const mouse = MOUSE.flatMap(([code, part]) => { const b = at.get(code); return b ? [{ code, part, b }] : []; });
  const lit = (k: string) => ({ 'data-bound': at.has(k) || undefined, 'data-on': lights(at.get(k), on) || undefined });
  return (
    <div ref={ref} className={c.wrap} data-testid="graph-board">
      <div className={c.sheet} style={{ width: BOARD.w * scale, height: BOARD.h * scale }}>
        <div className={c.scaled} style={{ width: BOARD.w, height: BOARD.h, transform: `scale(${scale})` }}>
          {CAPS.map((k) => {
            const b = at.get(k.code); const box = { left: k.x, top: k.y, width: k.w, height: k.h };
            return b
              ? <button key={k.code} type="button" className={c.key} style={box} aria-pressed={lights(b, on)} onClick={() => onPick(lights(b, on) ? null : b.actions[0])}>{k.text}<small>{b.name}</small></button>
              : <span key={k.code} className={c.key} data-idle="" style={box} aria-hidden="true">{k.text}</span>;
          })}
          <svg className={c.mouse} style={{ left: 842, top: 14 }} width={74} height={118} aria-hidden="true">
            <rect className={c.shell} x={2} y={2} width={70} height={114} rx={34} {...lit('MouseXY')} />
            <path className={c.part} {...lit('MouseLeft')} d="M34 6C18 7 6 20 6 38v14h28z" />
            <path className={c.part} {...lit('MouseRight')} d="M40 6c16 1 28 14 28 32v14H40z" />
            <rect className={c.part} {...(at.has('MouseWheelAxis') ? lit('MouseWheelAxis') : lit('MouseMiddle'))} x={31} y={18} width={12} height={26} rx={6} />
          </svg>
          {mouse.map(({ code, part, b }, i) => (
            <button
              key={code} type="button" className={c.call} aria-pressed={lights(b, on)} onClick={() => onPick(lights(b, on) ? null : b.actions[0])}
              style={i < 2 ? { left: 924, top: 14 + i * 62, width: 126, height: 56 } : { left: 842, top: 14 + 124 + (i - 2) * 50, width: 208, height: 46 }}
            >
              <b title={b.name}>{b.name}</b><span>{part}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ControlStage({ controls, layer, on, onPick }: { controls: GraphControls } & DrawProps) {
  const known = new Set(controls.device === 'gamepad' ? Object.keys(PAD_SPOTS) : [...CAPS.map((k) => k.code), ...MOUSE.map(([k]) => k as string)]);
  const rest = layer.bindings.filter((b) => !b.controls.some((k) => known.has(k)));
  const Draw = controls.device === 'gamepad' ? Pad : Board;
  return (
    <>
      <Draw layer={layer} on={on} onPick={onPick} />
      {rest.length ? <p className={c.also}><b>Not on the drawing:</b>{rest.map((b) => `${b.name} (${b.shown})`).join(', ')}</p> : null}
    </>
  );
}

/** Every action of the layer as a table: the reading of the drawing for a screen reader and for a quick look-up. */
export function ControlList({ layer, on, onPick }: DrawProps) {
  return (
    <table className={c.list}>
      <caption className={s.quiet}>{layer.name}: every action and its control</caption>
      <thead><tr><th scope="col">Action</th><th scope="col">Control</th></tr></thead>
      <tbody>
        {layer.bindings.map((b, i) => (
          <tr key={`${b.action}${i}`} data-on={on === b.action || undefined}>
            <td><button type="button" aria-pressed={on === b.action} onClick={() => onPick(on === b.action ? null : b.action)}>{b.name}</button></td>
            <td>{b.shown}{b.fixed ? ' (fixed)' : ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
