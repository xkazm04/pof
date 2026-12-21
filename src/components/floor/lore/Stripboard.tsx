'use client';

/**
 * The Stripboard itself, for one loaded lore document: state (search, filters, order, selection, hover, tab stop),
 * the keymap handlers, and the layout (mast | tools + board + legend | reader). Clicks on the board are delegated
 * through `data-*` attributes; rows are memoised so a selection re-renders only the rows whose marks change.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import type { Lore } from '@pof-std/contracts';
import type { FloorL2Index } from '@/lib/floor/types';
import { useFloorKeys, type KeyHandlers } from '../keys';
import { useReducedMotion } from '../media/useReducedMotion';
import { buildBoard, passes, type Sec, type Show } from './model';
import { LoreBody, LoreHead, rowsInView } from './LoreGrid';
import { LoreMast, LoreLegend } from './LoreMast';
import { LoreTools } from './LoreTools';
import { LoreReader, type ReaderActions } from './LoreReader';
import { LoreSources } from './LoreSources';
import { boardMarks, holeCount } from './marks';
import { cellOf, coord, moveFrom, tabOf } from './nav';
import { cx, fromAddress, l2ForRow, sameAddress, toAddress, type L2Target, type LoreSelection, type Sel } from './select';
import { norm, timelineWord } from './words';
import s from './LoreBoard.module.css';

export interface StripboardProps {
  room: string;
  lore: Lore;
  ix: FloorL2Index | null;
  heroSrc: string;
  onOpen: (room: string, kind: string, key: string) => void;
  onBack?: () => void;
  selection?: LoreSelection | null;
  onSelect?: (sel: LoreSelection | null) => void;
}

type Tab = { n: number; at: string };

export function Stripboard({ room, lore, ix, heroSrc, onOpen, onBack, selection, onSelect }: StripboardProps) {
  const b = useMemo(() => buildBoard(lore), [lore]);
  const reduced = useReducedMotion();
  const boardRef = useRef<HTMLDivElement>(null);
  const readerRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [show, setShowRaw] = useState<Show>('all');
  const [ord, setOrd] = useState<'story' | 'holes'>('story');
  const [fsort, setFsort] = useState<{ sec: Sec; key: string } | null>(null);
  const [local, setLocal] = useState<Sel | null>(() => fromAddress(b, selection));
  const [hot, setHot] = useState(-1);
  const [preview, setPreview] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab | null>(null);
  const [hole, setHole] = useState<{ ix: number; text: string }>({ ix: -1, text: '' });
  const [measure, setMeasure] = useState({ headH: 92, wide: false });
  const [sources, setSources] = useState(false);
  const [live, setLive] = useState('');
  /** After a render: a selection to scroll into view, and where the focus goes. */
  const after = useRef<{ reveal?: Sel | null; focus?: string | null; readerTop?: boolean }>({ reveal: local });

  const controlled = onSelect !== undefined;
  const sel: Sel | null = controlled && !sameAddress(toAddress(b, local), selection ?? null) ? fromAddress(b, selection) : local;
  const qn = norm(q);
  const order = useMemo(() => ({ ord, fsort }), [ord, fsort]);
  const inView = useMemo(() => rowsInView(b, show, qn, order), [b, show, qn, order]);
  const marks = useMemo(() => boardMarks(b, sel, preview, qn), [b, sel, preview, qn]);
  const counts = useMemo(() => {
    const n = (x: Show) => b.rows.filter((r) => passes(r, x, '')).length;
    return { all: b.rows.length, holes: n('holes'), missing: n('missing'), unknown: n('unknown') };
  }, [b]);
  const holeTotal = useMemo(() => holeCount(b, inView), [b, inView]);
  const defaultTab: Tab = inView.length ? { n: inView[0].n, at: 'n' } : { n: -1, at: 'h:0' };
  const tabNow = tab && (tab.n < 0 || inView.some((r) => r.n === tab.n)) ? tab : defaultTab;
  const rowTab = useMemo(() => (tabNow.n >= 0 ? tabNow : null), [tabNow]);

  const setShow = (x: Show) => { setShowRaw(x); setHole({ ix: -1, text: '' }); };

  const select = useCallback((next: Sel | null, opt: { scroll?: boolean; focus?: string | null } = {}) => {
    setLocal(next);
    onSelect?.(toAddress(b, next));
    setHot(-1);
    if (next?.t === 'row' && !passes(b.rows[next.n], show, qn)) { setShowRaw('all'); setQ(''); }
    after.current = { reveal: opt.scroll ? next : null, focus: opt.focus, readerTop: true };
    setLive(!next ? 'Showing all holes' : next.t === 'row' ? `${b.rows[next.n]?.name} selected`
      : next.t === 'ev' ? `Event ${b.ev[next.i].order}, ${b.ev[next.i].label}, ${timelineWord(b.ev[next.i].state)}`
        : next.t === 'hole' ? `Hole: ${lore.gaps.find((g) => g.id === next.id)?.title ?? next.id}` : `Stretch: ${next.act}`);
  }, [b, lore, onSelect, show, qn]);

  /* scroll and focus after a selection: the row into view, the reader to its focused facet, focus kept on a title */
  useLayoutEffect(() => {
    const a = after.current;
    after.current = {};
    const box = boardRef.current, rd = readerRef.current;
    if (a.reveal && box) {
      const n = a.reveal.t === 'row' ? a.reveal.n : a.reveal.t === 'hole' ? Math.min(...(b.holeRows.get(a.reveal.id)?.rows ?? [])) : NaN;
      const el = Number.isFinite(n) ? box.querySelector<HTMLElement>(`[data-r="${n}"]`) : null;
      el?.scrollIntoView?.({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
    }
    if (rd && a.readerTop) {
      const sc = rd.querySelector<HTMLElement>('[data-reader-scroll]'), f = rd.querySelector<HTMLElement>('[data-focus]');
      if (sc) sc.scrollTop = f ? f.getBoundingClientRect().top - sc.getBoundingClientRect().top - 2 : 0;
    }
    if (rd && a.focus !== undefined) {
      const el = a.focus ? rd.querySelector<HTMLElement>(a.focus) : rd.querySelector<HTMLElement>('h2');
      el?.focus({ preventScroll: true });
    }
  });

  /* the head's height (sticky section heads sit under it) and whether a strip is wide enough for its number */
  useEffect(() => {
    const box = boardRef.current;
    if (!box || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      const h = box.querySelector<HTMLElement>('[data-head]'), st = box.querySelector<HTMLElement>('[data-z="h"]');
      setMeasure({ headH: h?.offsetHeight ?? 92, wide: (st?.getBoundingClientRect().width ?? 0) >= 17 });
    });
    ro.observe(box);
    return () => ro.disconnect();
  }, []);

  const go = useCallback((key: string) => {
    const at = key.indexOf(':'), kind = key.slice(0, at), v = key.slice(at + 1);
    const next = fromAddress(b, { kind: kind as LoreSelection['kind'], key: v });
    if (next) select(next, { scroll: next.t === 'row' || next.t === 'hole', focus: null });
  }, [b, select]);

  const open = useCallback((t: L2Target) => onOpen(t[0], t[1], t[2]), [onOpen]);

  const activate = useCallback((el: HTMLElement) => {
    const { z, i, row } = coord(el);
    const r = row ? b.rows[Number(row.dataset.r)] : undefined;
    if (z === 'h') { select(sel?.t === 'ev' && sel.i === i ? null : { t: 'ev', i }); return; }
    if (!r) return;
    if (z === 'n') select(sel?.t === 'row' && sel.n === r.n && !sel.f && sel.i == null ? null : { t: 'row', n: r.n });
    else if (z === 'f') select({ t: 'row', n: r.n, f: r.keys[i] });
    else select(r.evSet.has(i) ? { t: 'ev', i } : { t: 'row', n: r.n, i });
  }, [b, sel, select]);

  const focusCell = (el: HTMLElement) => { setTab(tabOf(el)); el.focus({ preventScroll: false }); };

  const jump = useCallback((sec: string) => {
    const box = boardRef.current;
    if (!box) return;
    const behavior: ScrollBehavior = reduced ? 'auto' : 'smooth';
    if (sec === 'top') { box.scrollTo?.({ top: 0, behavior }); return; }
    const el = box.querySelector<HTMLElement>(`[data-sec="${sec}"]`);
    if (el) box.scrollTo?.({ top: el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - measure.headH, behavior });
  }, [reduced, measure.headH]);

  const nextHole = useCallback((dir: 1 | -1) => {
    const list = [...(boardRef.current?.querySelectorAll<HTMLElement>('[data-hole]') ?? [])];
    if (!list.length) return;
    const ix2 = (hole.ix + dir + list.length) % list.length;
    const el = list[ix2];
    setHole({ ix: ix2, text: `${ix2 + 1} / ${list.length}` });
    focusCell(el);
    activate(el);
    el.scrollIntoView?.({ block: 'nearest' });
  }, [hole.ix, activate]);

  const resetFilters = () => { setShow('all'); setFsort(null); setOrd('story'); setQ(''); };
  const filtered = show !== 'all' || !!fsort || ord !== 'story' || !!q;
  const selRow = sel?.t === 'row' ? b.rows[sel.n] : undefined;
  const selL2 = selRow ? l2ForRow(ix, selRow) : null;

  const handlers: KeyHandlers = {
    'lore.search': () => { inputRef.current?.focus(); inputRef.current?.select(); },
    'lore.nextHole': () => nextHole(1),
    'lore.prevHole': () => nextHole(-1),
    'lore.activate': () => {
      const act = document.activeElement;
      if (act === inputRef.current) { const c = boardRef.current?.querySelector<HTMLElement>('[data-r] [data-z="n"]'); if (c) { focusCell(c); activate(c); } return; }
      const c = cellOf(act);
      if (c && boardRef.current?.contains(c)) activate(c);
      else if (act instanceof HTMLElement && boardRef.current?.closest('[data-lore-root]')?.contains(act)) act.click();
    },
  };
  const moveKey = (key: string) => {
    const box = boardRef.current;
    if (!box) return;
    const cur = cellOf(document.activeElement);
    const start = cur && box.contains(cur) ? cur : box.querySelector<HTMLElement>('[tabindex="0"][data-z]');
    if (!start) return;
    if (start !== cur) { start.focus(); return; }
    const next = moveFrom(box, start, key);
    if (!next) return;
    focusCell(next);
    const z = next.dataset.z;
    setHot(z === 'e' || z === 'h' ? Number(next.dataset.i) : -1);
    if (sel && z !== 'h') activate(next);
  };
  /* The registry hands over the binding, not the press; the arrow / page / end key is the event being dispatched.
     Seam for the keymap owner: `useFloorKeys` could pass the KeyboardEvent to the handler. */
  const pressed = (fallback: string) => {
    const e = typeof window !== 'undefined' ? window.event : undefined;
    return e instanceof KeyboardEvent ? e.key : fallback;
  };
  handlers['lore.move'] = (bd) => moveKey(pressed(bd.keys[0]));
  handlers['lore.page'] = (bd) => moveKey(pressed(bd.keys[0]));
  handlers['lore.ends'] = (bd) => moveKey(pressed(bd.keys[0]));
  if (selL2) handlers['lore.open'] = () => open(selL2);
  if (q || sel || filtered || onBack) {
    handlers['lore.back'] = () => {
      if (document.activeElement === inputRef.current && q) { setQ(''); return; }
      if (sel) { const was = sel; select(null, { focus: was.t === 'hole' ? `[data-hole-id="${CSS.escape(was.id)}"]` : null }); return; }
      if (filtered) { resetFilters(); return; }
      onBack?.();
    };
  }
  if (sources) handlers['dialog.close'] = () => setSources(false);
  useFloorKeys({ scopes: sources ? ['map', 'room', 'dialog'] : ['map', 'room'], surfaces: { room: 'lore' } }, handlers);

  const actions: ReaderActions = useMemo(() => ({
    go,
    hole: (id: string) => { const off = sel?.t === 'hole' && sel.id === id; select(off ? null : { t: 'hole', id }, { scroll: !off, focus: off ? `[data-hole-id="${CSS.escape(id)}"]` : null }); },
    clear: () => { const was = sel; select(null, { focus: was?.t === 'hole' ? `[data-hole-id="${CSS.escape(was.id)}"]` : null }); },
    open,
    preview: (id: string | null) => setPreview(id),
  }), [go, open, select, sel]);

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const t = e.target instanceof Element ? e.target : null;
    const cell = t?.closest<HTMLElement>('[data-z]');
    if (cell) { setTab(tabOf(cell)); activate(cell); return; }
    const btn = t?.closest<HTMLElement>('button');
    if (!btn) return;
    const d = btn.dataset;
    if (d.sort) { const [sec, key] = d.sort.split('|') as [Sec, string]; setFsort(fsort && fsort.sec === sec && fsort.key === key ? null : { sec, key }); jump(sec); }
    else if (d.jump) jump(d.jump);
    else if (d.act) { const act = d.act; select(sel?.t === 'act' && sel.act === act ? null : { t: 'act', act }); }
  };
  const onDoubleClick = (e: MouseEvent<HTMLDivElement>) => {
    const nm = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-z="n"]') : null;
    const row = nm?.closest<HTMLElement>('[data-r]');
    const t = row ? l2ForRow(ix, b.rows[Number(row.dataset.r)]) : null;
    if (t) open(t);
  };
  const onPointerOver = (e: PointerEvent<HTMLDivElement>) => {
    const c = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-z="e"],[data-z="h"],[data-head] [data-i]') : null;
    setHot(c?.dataset.i != null ? Number(c.dataset.i) : -1);
  };

  const band = (kind: string, i: number) => (
    <i key={`${kind}${i}`} className={cx(s, 'band', `band-${kind}`)} aria-hidden="true"
      style={{ '--x': b.x0[i], '--w': (b.x0[i + 1] ?? 100) - b.x0[i] } as CSSProperties} />
  );
  const cap = hot >= 0 ? hot : sel?.t === 'ev' ? sel.i : -1;
  const headTab = tabNow.n < 0 ? Number(tabNow.at.slice(2)) : -1;

  return (
    <section data-testid="floor-lore" data-room={room} data-wing="story" data-lore-root="" className={s.lx}
      style={{ '--lx-headh': `${measure.headH}px` } as CSSProperties} aria-label="Codex / lore">
      <LoreMast b={b} heroSrc={heroSrc} onJump={jump} onMissing={(sec) => { setShow(show === 'missing' ? 'all' : 'missing'); jump(sec); }} onSources={() => setSources(true)} />
      <div className={s['lx-main']}>
        <section className={s['lx-wrap']} aria-label="Lore stripboard">
          <LoreTools q={q} onQ={setQ} onSubmit={() => handlers['lore.activate']?.({ scope: 'room', keys: ['Enter'], action: 'lore.activate', label: '', source: '' })}
            inputRef={inputRef} show={show} counts={counts} onShow={(x) => setShow(show === x && x !== 'all' ? 'all' : x)}
            ord={ord} sorted={!!fsort} onOrd={(o) => { setOrd(o); setFsort(null); }} onNext={nextHole} holeAt={hole.text || (holeTotal ? '' : '0')} />
          <div ref={boardRef} className={cx(s, 'lx-board', measure.wide && 'wide', marks.lensing && 'lensing')} role="grid" data-board=""
            aria-label="Lore coverage: rows are characters, places, threads and factions; columns are their facets, then the story events in order"
            style={{ '--lx-cols': b.cols } as CSSProperties} onClick={onClick} onDoubleClick={onDoubleClick} onPointerOver={onPointerOver} onPointerLeave={() => setHot(-1)}>
            <div className={s['lx-inner']}>
              <LoreHead b={b} m={{ hot, csel: marks.csel, lit: marks.lit, rel: marks.rel, found: marks.found, actOn: marks.actOn, cap, tab: headTab }} />
              <div className={s['lx-body']}>
                {hot >= 0 && band('hot', hot)}
                {[...marks.csel].map((i) => band('csel', i))}
                {[...marks.lit].map((i) => band('lit', i))}
                <LoreBody b={b} show={show} qn={qn} order={order} marks={marks.rows} tab={rowTab} />
              </div>
            </div>
          </div>
          <LoreLegend />
        </section>
        <LoreReader b={b} sel={sel} ix={ix} a={actions} readerRef={readerRef} />
      </div>
      <div className={s.sr} aria-live="polite">{live}</div>
      <LoreSources lore={lore} open={sources} onClose={() => setSources(false)} />
    </section>
  );
}
