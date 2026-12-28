'use client';

/**
 * The grid: weapons down, enemies across. Choosing redraws no cell: the chosen row, column and cell are marked on the
 * elements themselves, and rows are memoised on their values. One click handler for all of them.
 */
import { memo, useLayoutEffect, useMemo, type CSSProperties, type MouseEvent, type RefObject } from 'react';
import type { CombatSide, CombatValue } from '@/lib/floor/model/combat';
import type { Way } from './compare';
import { cellWord, sayValue, type Scale } from './model';
import type { Chosen } from './place';
import { cellLook } from './shade';
import { changeView, viewOf } from './session';
import type { WeaponRow } from './useCombatShown';
import { columnWidth } from './columns';
import s from './Grid.module.css';

/** `was`, `way`: what the test before said of this pair, when that is not what it says now. */
interface CellProps { v: CombatValue; r: number; c: number; scale: Scale; limit: number | null; label: string; was?: string; way?: Way }
const Cell = memo(function Cell({ v, r, c, scale, limit, label, was, way }: CellProps) {
  return (
    <button type="button" role="gridcell" className={s.cell} data-r={r} data-c={c} data-look={cellLook(v, scale)} data-way={way} tabIndex={-1} aria-label={`${label}: ${sayValue(v, limit)}${was ? `, was ${was}` : ''}`}>
      {cellWord(v)}
    </button>
  );
});

const Row = memo(function Row({ row, r, enemies, scale, limit }: { row: WeaponRow; r: number; enemies: readonly CombatSide[]; scale: Scale; limit: number | null }) {
  return (
    <div className={s.row} role="row">
      <button type="button" role="rowheader" className={s.name} data-r={r} data-c={-1} tabIndex={-1}>{row.side.name}</button>
      {row.values.map((v, c) => <Cell key={enemies[c].id} v={v} r={r} c={c} scale={scale} limit={limit} label={`${row.side.name} against ${enemies[c].name}`} was={row.changes?.[c]?.was} way={row.changes?.[c]?.way} />)}
    </div>
  );
});

const Heads = memo(function Heads({ enemies }: { enemies: readonly CombatSide[] }) {
  return (
    <div className={`${s.row} ${s.heads}`} role="row">
      <span className={s.corner} role="columnheader"><small>Seconds to kill</small>Weapon {'\u2193'} Enemy {'\u2192'}</span>
      {enemies.map((e, c) => <button key={e.id} type="button" role="columnheader" className={s.head} data-r={-1} data-c={c} tabIndex={-1}>{e.name}</button>)}
    </div>
  );
});

export interface GridProps {
  gameId: string;
  weapons: readonly WeaponRow[];
  enemies: readonly CombatSide[];
  scale: Scale;
  limit: number | null;
  chosen: Chosen | null;
  boardRef: RefObject<HTMLDivElement | null>;
  onPick: (chosen: Chosen) => void;
}

export function Grid({ gameId, weapons, enemies, scale, limit, chosen, boardRef, onPick }: GridProps) {
  const weapon = chosen && chosen.kind !== 'enemy' ? chosen.weapon : null;
  const enemy = chosen && chosen.kind !== 'weapon' ? chosen.enemy : null;
  const r = useMemo(() => weapons.findIndex((w) => w.side.id === weapon), [weapons, weapon]);
  const c = useMemo(() => enemies.findIndex((e) => e.id === enemy), [enemies, enemy]);

  useLayoutEffect(() => {
    const box = boardRef.current;
    if (!box) return;
    for (const el of box.querySelectorAll('[data-mark]')) { el.removeAttribute('data-mark'); el.removeAttribute('aria-current'); }
    for (const el of box.querySelectorAll('[tabindex="0"]')) el.setAttribute('tabindex', '-1');
    if (r >= 0) for (const el of box.querySelectorAll(`[data-r="${r}"]`)) el.setAttribute('data-mark', 'line');
    if (c >= 0) for (const el of box.querySelectorAll(`[data-c="${c}"]`)) el.setAttribute('data-mark', 'column');
    const me = r >= 0 || c >= 0 ? box.querySelector(`[data-r="${r}"][data-c="${c}"]`) : null;
    me?.setAttribute('data-mark', 'me');
    me?.setAttribute('aria-current', 'true');
    (me ?? box.querySelector('[data-r="0"][data-c="0"]'))?.setAttribute('tabindex', '0');
    me?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [boardRef, weapons, enemies, r, c]);

  // The grid is where it was left: after another place of the Floor Plan.
  useLayoutEffect(() => {
    const box = boardRef.current;
    if (box) { box.scrollTop = viewOf(gameId).top; box.scrollLeft = viewOf(gameId).left; }
  }, [boardRef, gameId]);

  // Each column as wide as its own name needs; a wider board shares what is left.
  const columns = useMemo(() => {
    const widths = enemies.map((e) => columnWidth(e.name));
    return { '--cols': widths.map((w) => `minmax(${w}px, 1fr)`).join(' '), '--sum': `${widths.reduce((a, b) => a + b, 0)}px` } as CSSProperties;
  }, [enemies]);

  const press = (e: MouseEvent) => {
    const el = (e.target as Element).closest<HTMLElement>('[data-r]');
    if (!el) return;
    const w = weapons[Number(el.dataset.r)]?.side.id, en = enemies[Number(el.dataset.c)]?.id;
    if (w !== undefined && en !== undefined) onPick({ kind: 'pair', weapon: w, enemy: en });
    else if (w !== undefined) onPick({ kind: 'weapon', weapon: w });
    else if (en !== undefined) onPick({ kind: 'enemy', enemy: en });
  };

  return (
    <div ref={boardRef} className={s.board} role="grid" aria-label="Seconds to kill, weapons down and enemies across" aria-rowcount={weapons.length + 1} aria-colcount={enemies.length + 1}
      data-role="combat-grid" style={columns} onClick={press}
      onScroll={(e) => changeView(gameId, { top: e.currentTarget.scrollTop, left: e.currentTarget.scrollLeft }, true)}>
      <Heads enemies={enemies} />
      {weapons.map((w, i) => <Row key={w.side.id} row={w} r={i} enemies={enemies} scale={scale} limit={limit} />)}
    </div>
  );
}
