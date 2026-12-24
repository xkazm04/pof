'use client';

/**
 * The Stripboard itself, for one loaded lore document: state (search, filters, order, selection, tab stop), the
 * keymap handlers, and the layout (mast | tools + board + key | reader), with a row's full record laid over it.
 * Clicks on the board are delegated through `data-*` attributes; rows are memoised so a selection re-renders only
 * the rows whose marks change, and what the pointer is on lives outside React state (`hot.ts`).
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import type { Lore } from '@pof-std/contracts';
import type { FloorL2Index } from '@/lib/floor/types';
import type { FloorSource } from '../data/floorSource';
import { useReducedMotion } from '../media/useReducedMotion';
import { buildBoard, eventAt, passes, type Board, type Sec, type Show } from '@/lib/floor/lore/model';
import { LoreBody, LoreHead, rowsInView } from './LoreGrid';
import { LoreMast, LoreLegend } from './LoreMast';
import { LoreTools } from './LoreTools';
import { LoreReader } from './LoreReader';
import { LoreRecord } from './LoreRecord';
import { LoreSources } from './LoreSources';
import type { Proof, ReaderActions } from './proof';
import { boardMarks, holeCount } from './marks';
import { coord, tabOf } from './nav';
import { citeIndex } from '@/lib/floor/lore/cite';
import { holeTitle } from '@/lib/floor/lore/holes';
import { createHot, useHotCol, type HotStore } from './hot';
import { recordSteps } from './steps';
import { keepView, recallView } from './session';
import { useFaces } from './load';
import { useCanHand } from '../thoughts/thoughtMemory';
import { useLoreKeys } from './useLoreKeys';
import { showPane, stepOut, useLorePane, type Pane } from './onePane';
import { LorePaneSwitch } from './LorePaneSwitch';
import { cx, fromAddress, l2ForRow, recordAddress, sameAddress, toAddress, type L2Target, type LoreSelection, type Sel } from './select';
import { actLabel, norm, plural, timelineWord } from '@/lib/floor/lore/words';
import s from './LoreBoard.module.css';

export interface StripboardProps {
  source: FloorSource;
  gameId: string;
  room: string;
  lore: Lore;
  ix: FloorL2Index | null;
  noPages?: boolean;
  heroSrc: string;
  onOpen: (room: string, kind: string, key: string) => void;
  onBack?: () => void;
  selection?: LoreSelection | null;
  onSelect?: (sel: LoreSelection | null) => void;
}

type Tab = { n: number; at: string };
/** After a render: a selection to scroll into view, and where the focus goes. */
interface After { reveal?: Sel | null; focus?: string | null; readerTop?: boolean; top?: number; row?: number }
const holeSay = (b: Board, id: string) => { const g = b.lore.gaps.find((x) => x.id === id); return g ? holeTitle(b, g) : ''; };
const holeButton = (id: string) => `[data-hole-id="${CSS.escape(id)}"]`;

function Band({ b, kind, i }: { b: Board; kind: 'hot' | 'csel' | 'lit'; i: number }) {
  return <i className={cx(s, 'band', `band-${kind}`)} aria-hidden="true" style={{ '--x': b.x0[i], '--w': b.w[i] } as CSSProperties} />;
}
function HotBand({ b, hot }: { b: Board; hot: HotStore }) {
  const i = useHotCol(hot);
  return i >= 0 ? <Band b={b} kind="hot" i={i} /> : null;
}

export function Stripboard({ source, gameId, room, lore, ix, noPages = false, heroSrc, onOpen, onBack, selection, onSelect }: StripboardProps) {
  const b = useMemo(() => buildBoard(lore), [lore]);
  const cites = useMemo(() => citeIndex(lore), [lore]);
  const acts = useMemo(() => new Set(b.runs.map((r) => r.act)), [b]);
  const hot = useMemo(() => createHot(), []);
  const reduced = useReducedMotion();
  const boardRef = useRef<HTMLDivElement>(null);
  const readerRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const sliceRef = useRef<HTMLDivElement>(null);
  const [start] = useState(() => recallView(gameId));
  const [q, setQ] = useState(start.q);
  const [show, setShowRaw] = useState<Show>(start.show);
  const [ord, setOrd] = useState(start.ord);
  const [fsort, setFsort] = useState(start.fsort);
  const [holesBy, setHolesBy] = useState(start.holesBy);
  const [local, setLocal] = useState<Sel | null>(() => fromAddress(b, selection));
  const [onlyFor, setOnlyFor] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab | null>(null);
  const [hole, setHole] = useState(0);
  const [measure, setMeasure] = useState({ headH: 92, wide: false });
  const [sources, setSources] = useState<{ at: string | null; said?: string } | null>(null);
  const [live, setLive] = useState('');
  const after = useRef<After>({ reveal: local, top: start.top, ...(local?.t === 'row' && !local.rec && b.rows[local.n].key === start.row ? { row: local.n } : {}) });

  const controlled = onSelect !== undefined;
  const sel: Sel | null = controlled && !sameAddress(toAddress(b, local), selection ?? null) ? fromAddress(b, selection) : local;
  const record = sel?.t === 'row' && sel.rec ? b.rows[sel.n] : undefined;
  const gone = !sel && !!selection && !fromAddress(b, selection);
  const { one, pane } = useLorePane(!!sel);
  const selected = !!sel;
  /** The history address of a selection (the room itself for none). */
  const placeOf = useCallback((a: LoreSelection | null) => (a ? { layer: 'item' as const, room, kind: a.kind, key: a.key } : { layer: 'room' as const, room }), [room]);
  const at = toAddress(b, sel);
  const atKey = at ? `${at.kind}:${at.key}` : '';
  const its = useMemo(() => (sel?.t === 'hole' ? b.holeRows.get(sel.id)?.rows ?? [] : sel?.t === 'ev' ? b.evRows[sel.i] : []), [b, sel]);
  const onlyOn = onlyFor === atKey && its.length > 0;
  const only = useMemo(() => (onlyOn ? new Set(its) : null), [onlyOn, its]);
  const qn = norm(q);
  const order = useMemo(() => ({ ord, fsort }), [ord, fsort]);
  const inView = useMemo(() => rowsInView(b, show, qn, order, only), [b, show, qn, order, only]);
  const marks = useMemo(() => boardMarks(b, sel, preview, qn), [b, sel, preview, qn]);
  const counts = useMemo(() => {
    const n = (x: Show) => b.rows.filter((r) => passes(r, x, '')).length;
    return { all: b.rows.length, holes: n('holes'), missing: n('missing'), unknown: n('unknown') };
  }, [b]);
  const holeTotal = useMemo(() => holeCount(b, inView), [b, inView]);
  const selRow = sel?.t === 'row' ? sel.n : -1;
  const tabAt = useMemo<Tab>(() => (tab && (tab.n < 0 || inView.some((r) => r.n === tab.n)) ? tab : inView.some((r) => r.n === selRow) ? { n: selRow, at: 'n' } : inView.length ? { n: inView[0].n, at: 'n' } : { n: -1, at: 'h:0' }), [tab, inView, selRow]);
  const rowTab = useMemo(() => (tabAt.n >= 0 ? tabAt : null), [tabAt]);
  const faces = useFaces(source, gameId, lore, sel?.t === 'row');

  const setShow = (x: Show) => { setShowRaw(x); setHole(0); };

  /* how the board was left: kept for this session, read again when the room mounts next */
  const view = useRef(start);
  useEffect(() => { view.current = { ...view.current, q, show, ord, fsort, holesBy, row: selRow >= 0 ? b.rows[selRow].key : '' }; });
  useEffect(() => () => keepView(gameId, view.current), [gameId]);

  const select = useCallback((next: Sel | null, opt: { scroll?: boolean; focus?: string | null } = {}) => {
    hot.set(-1);
    if (next?.t === 'row' && !passes(b.rows[next.n], show, qn)) { setShowRaw('all'); setQ(''); }
    after.current = { reveal: opt.scroll ? next : null, focus: one && opt.focus === undefined ? null : opt.focus, readerTop: true };
    setLocal(next);
    const to = toAddress(b, next);
    if (one) showPane(next ? 'entry' : 'holes', selected, placeOf(to), () => onSelect?.(to));
    else onSelect?.(to);
    setLive(!next ? 'Showing all holes' : next.t === 'row' ? `${b.rows[next.n]?.name} selected`
      : next.t === 'ev' ? `Event ${b.ev[next.i].order}, ${b.ev[next.i].label}, ${timelineWord(b.ev[next.i].state)}`
        : next.t === 'hole' ? `Hole: ${holeSay(b, next.id)}` : `Part of the story: ${actLabel(next.act)[1]}`);
  }, [b, onSelect, show, qn, hot, one, selected, placeOf]);

  /* scroll and focus after a selection: the row into view, the reader to its focused facet, focus kept on a title */
  useLayoutEffect(() => {
    const a = after.current;
    after.current = {};
    const box = boardRef.current, rd = readerRef.current;
    if (a.top && box) box.scrollTop = a.top;
    if (a.reveal && box) {
      const n = a.reveal.t === 'row' ? a.reveal.n : a.reveal.t === 'hole' ? Math.min(...(b.holeRows.get(a.reveal.id)?.rows ?? [])) : NaN;
      const el = Number.isFinite(n) ? box.querySelector<HTMLElement>(`[data-r="${n}"]`) : null;
      el?.scrollIntoView?.({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
    }
    if (a.row !== undefined) box?.querySelector<HTMLElement>(`[data-r="${a.row}"] [data-z="n"]`)?.focus({ preventScroll: true });
    if (rd && a.readerTop) {
      const sc = rd.querySelector<HTMLElement>('[data-reader-scroll]'), f = rd.querySelector<HTMLElement>('[data-focus]');
      if (sc) sc.scrollTop = f ? f.getBoundingClientRect().top - sc.getBoundingClientRect().top - 2 : 0;
    }
    if (rd && a.focus !== undefined) (a.focus ? rd.querySelector<HTMLElement>(a.focus) : rd.querySelector<HTMLElement>('h2'))?.focus({ preventScroll: true });
  });

  /* a board that was off the screen is put back where it was read */
  useLayoutEffect(() => { if (one && pane === 'board' && boardRef.current) boardRef.current.scrollTop = view.current.top; }, [one, pane]);

  /* leaving a full record puts the focus back on the row it was opened from */
  const wasRecord = useRef(-1);
  const recordN = record ? record.n : -1;
  useEffect(() => {
    const was = wasRecord.current;
    wasRecord.current = recordN;
    if (recordN >= 0 || was < 0) return;
    const cell = boardRef.current?.querySelector<HTMLElement>(`[data-r="${was}"] [data-z="n"]`);
    cell?.focus({ preventScroll: true });
    cell?.scrollIntoView?.({ block: 'nearest' });
  }, [recordN]);

  /* the head's height (sticky section heads sit under it) and whether a strip is wide enough for its number */
  useEffect(() => {
    const box = boardRef.current;
    if (!box || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      const h = box.querySelector<HTMLElement>('[data-head]'), st = box.querySelector<HTMLElement>('[data-z="h"]');
      const next = { headH: h?.offsetHeight ?? 92, wide: (st?.getBoundingClientRect().width ?? 0) >= 14.5 };
      setMeasure((m) => (m.headH === next.headH && m.wide === next.wide ? m : next));
    });
    ro.observe(box);
    return () => ro.disconnect();
  }, []);

  const go = useCallback((key: string) => {
    const cut = key.indexOf(':');
    const next = fromAddress(b, { kind: key.slice(0, cut) as LoreSelection['kind'], key: key.slice(cut + 1) });
    if (next) select(next, { scroll: next.t === 'row' || next.t === 'hole', focus: null });
  }, [b, select]);
  const open = useCallback((t: L2Target) => onOpen(t[0], t[1], t[2]), [onOpen]);
  /* a record is its own page: it adds a step to the browser's history, a selection never does */
  const openRecord = useCallback((n: number) => {
    setLocal({ t: 'row', n, rec: true });
    const to = recordAddress(b.rows[n]);
    if (controlled) onOpen(room, to.kind, to.key);
  }, [b, controlled, onOpen, room]);
  const leaveRecord = useCallback(() => {
    if (controlled && onBack) { onBack(); return; }
    if (record) select({ t: 'row', n: record.n }, { scroll: true, focus: null });
  }, [controlled, onBack, record, select]);

  /* stepping to the next record of the same kind replaces the address: Esc still leaves to the board in one step */
  const steps = useMemo(() => { const to = record && recordAddress(record); return to ? recordSteps(lore, to.kind, to.key) : null; }, [record, lore]);
  const stepRecord = useCallback((dir: 1 | -1) => {
    const to = dir < 0 ? steps?.prev : steps?.next;
    if (!to || !record) return;
    const next = fromAddress(b, { kind: recordAddress(record).kind, key: to.key });
    setLocal(next);
    onSelect?.(toAddress(b, next));
    setLive(to.name);
  }, [b, steps, record, onSelect]);

  const activate = useCallback((el: HTMLElement) => {
    const { z, i, row } = coord(el);
    const r = row ? b.rows[Number(row.dataset.r)] : undefined;
    // on one pane a second press shows the entry again; it never takes the selection away unseen
    if (z === 'h') { select(!one && sel?.t === 'ev' && sel.i === i ? null : { t: 'ev', i }); return; }
    if (!r) return;
    if (z === 'n') select(!one && sel?.t === 'row' && sel.n === r.n && !sel.f && sel.i == null ? null : { t: 'row', n: r.n });
    else if (z === 'f') select({ t: 'row', n: r.n, f: r.keys[i] });
    else select({ t: 'ev', i });
  }, [b, sel, select, one]);

  const focusCell = useCallback((el: HTMLElement) => { setTab(tabOf(el)); el.focus({ preventScroll: false }); }, []);

  const jump = useCallback((sec: string) => {
    const box = boardRef.current;
    if (!box) return;
    const behavior: ScrollBehavior = reduced ? 'auto' : 'smooth';
    if (sec === 'top') { box.scrollTo?.({ top: 0, behavior }); return; }
    const el = box.querySelector<HTMLElement>(`[data-sec="${sec}"]`);
    if (el) box.scrollTo?.({ top: el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - measure.headH, behavior });
  }, [reduced, measure.headH]);

  const showTo = useCallback((next: Pane) => {
    if (next === 'entry' && !selected) return;
    if (next === 'holes') { setLocal(null); showPane('holes', selected, placeOf(null), () => onSelect?.(null)); }
    else showPane(next, selected, placeOf(toAddress(b, sel)), () => {});
  }, [b, sel, selected, placeOf, onSelect]);
  /* from the heading's figures: on one pane the board comes first, then the section on it */
  const pending = useRef('');
  const toSection = useCallback((sec: string) => {
    if (!one) { jump(sec); return; }
    pending.current = sec;
    showTo('board');
  }, [one, jump, showTo]);
  useLayoutEffect(() => {
    if (pane !== 'board' || !pending.current) return;
    jump(pending.current);
    pending.current = '';
  }, [pane, jump]);
  // A gauge's "missing" always shows them; the tool bar is where the filter is taken off.
  const onMissing = useCallback((sec: string) => { setShowRaw('missing'); setHole(0); toSection(sec); }, [toSection]);
  const onSources = useCallback(() => setSources({ at: null }), []);

  const nextMissing = useCallback((dir: 1 | -1) => {
    const list = [...(boardRef.current?.querySelectorAll<HTMLElement>('[data-hole]') ?? [])];
    if (!list.length) return;
    const n = ((hole || (dir > 0 ? 0 : 1)) - 1 + dir + list.length) % list.length;
    const el = list[n];
    setHole(n + 1);
    focusCell(el);
    if (el.dataset.z === 'h') select({ t: 'ev', i: Number(el.dataset.i) });
    else activate(el);
    el.scrollIntoView?.({ block: 'nearest' });
  }, [hole, activate, focusCell, select]);

  const filtered = show !== 'all' || !!fsort || ord !== 'story' || !!q;
  const keys = useLoreKeys({
    boardRef, inputRef, sliceRef, hot, selected: !!sel, focusCell, activate, next: nextMissing,
    open: record ? null : sel?.t === 'row' ? () => { const t = l2ForRow(ix, b.rows[sel.n]); if (t) open(t); else openRecord(sel.n); } : null,
    recordOpen: record ? () => { const t = l2ForRow(ix, record); if (t) open(t); } : null,
    leaveRecord: record ? leaveRecord : null, stepRecord,
    clearSearch: q ? () => setQ('') : null,
    clearSelection: one && pane !== 'holes' ? () => stepOut(selected, placeOf(toAddress(b, sel)), () => { setLocal(null); onSelect?.(null); })
      : sel || gone ? () => select(null, { focus: sel?.t === 'hole' ? holeButton(sel.id) : null }) : null,
    clearFilters: filtered && !one ? () => { setShow('all'); setFsort(null); setOrd('story'); setQ(''); } : null,
    back: onBack ?? null, closeSources: sources ? () => setSources(null) : null,
  });

  const actions = useMemo<ReaderActions>(() => ({
    go, open, record: openRecord,
    hole: (id) => { const off = !one && sel?.t === 'hole' && sel.id === id; select(off ? null : { t: 'hole', id }, { scroll: !off, focus: off ? holeButton(id) : null }); },
    clear: () => select(null, { focus: sel?.t === 'hole' ? holeButton(sel.id) : null }),
    source: (path, said) => setSources({ at: path, said }),
    preview: (id) => setPreview(id),
  }), [go, open, openRecord, select, sel, one]);
  const canHand = useCanHand(gameId);
  const proof = useMemo<Proof>(() => ({ b, ix, noPages, source, hand: canHand ? 'tell' : 'copy', gameId, cites, acts, faces, a: actions }), [b, ix, noPages, source, canHand, gameId, cites, acts, faces, actions]);
  /* under an open record the reader is out of reach: it speaks for nothing */
  const beside = useMemo<Proof>(() => (record ? { ...proof, hand: 'none' } : proof), [proof, record]);

  /** The event column under a pointer on a row's timeline. */
  const colAt = (tl: HTMLElement, x: number) => { const r = tl.getBoundingClientRect(); return r.width ? eventAt(b, ((x - r.left) / r.width) * 100) : -1; };
  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const t = e.target instanceof Element ? e.target : null;
    const cell = t?.closest<HTMLElement>('[data-z]');
    if (cell) { setTab(tabOf(cell)); activate(cell); return; }
    const row = t?.closest<HTMLElement>('[data-r]');
    if (row) {
      const tl = t?.closest<HTMLElement>('[data-tl]');
      select({ t: 'row', n: Number(row.dataset.r), ...(tl ? { i: colAt(tl, e.clientX) } : {}) });
      return;
    }
    const d = t?.closest<HTMLElement>('button')?.dataset;
    if (!d) return;
    if (d.sort) { const [sec, key] = d.sort.split('|') as [Sec, string]; setFsort(fsort && fsort.sec === sec && fsort.key === key ? null : { sec, key }); jump(sec); }
    else if (d.jump) jump(d.jump);
    else if (d.act) { const act = d.act; select(sel?.t === 'act' && sel.act === act ? null : { t: 'act', act }); }
  };
  const onDoubleClick = (e: MouseEvent<HTMLDivElement>) => {
    const row = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-z="n"]')?.closest<HTMLElement>('[data-r]') : null;
    if (!row) return;
    const n = Number(row.dataset.r), t = l2ForRow(ix, b.rows[n]);
    if (t) open(t); else openRecord(n);
  };
  /* the read-out line says what the pointer or the keyboard is on */
  const readAt = (target: EventTarget, x?: number) => {
    const t = target instanceof Element ? target : null;
    const c = t?.closest<HTMLElement>('[data-z]'), n = Number(t?.closest<HTMLElement>('[data-r]')?.dataset.r ?? -1);
    if (c?.dataset.z === 'e' || c?.dataset.z === 'h') { hot.set(Number(c.dataset.i), n); return; }
    if (c?.dataset.z === 'f' && n >= 0) { hot.facet(n, b.rows[n].keys[Number(c.dataset.i)]); return; }
    const head = t?.closest<HTMLElement>('[data-col]')?.dataset.col?.split('|');
    if (head) { hot.head(head[0] as Sec, head[1]); return; }
    const part = t?.closest<HTMLElement>('[data-act]')?.dataset.act;
    if (part) { hot.act(part); return; }
    const tl = x === undefined ? null : t?.closest<HTMLElement>('[data-tl]');
    if (tl && x !== undefined) hot.set(colAt(tl, x), n); else hot.set(-1);
  };

  const headMarks = useMemo(() => ({
    csel: marks.csel, lit: marks.lit, rel: marks.rel, found: marks.found, actOn: marks.actOn,
    cap: sel?.t === 'ev' ? sel.i : -1, tab: tabAt.n < 0 ? Number(tabAt.at.slice(2)) : -1,
  }), [marks, sel, tabAt]);

  return (
    <section data-testid="floor-lore" data-room={room} data-wing="story" data-lore-root="" data-pane={one ? pane : undefined} className={s.lx}
      style={{ '--lx-headh': `${measure.headH}px`, '--lx-events': b.ev.length } as CSSProperties} aria-label="Lore">
      <div className={s['lx-under']} inert={!!record}>
        <LoreMast b={b} heroSrc={heroSrc} onJump={toSection} onMissing={onMissing} onSources={onSources} />
        {one && <LorePaneSwitch pane={pane} holes={lore.gaps.length} selected={selected} onShow={showTo} />}
        <div className={s['lx-main']}>
          <section className={s['lx-wrap']} aria-label="Lore board">
            <LoreTools q={q} onQ={(x) => { setQ(x); setHole(0); }} onSubmit={keys.submitSearch} inputRef={inputRef} show={show} counts={counts} onShow={(x) => setShow(show === x && x !== 'all' ? 'all' : x)}
              ord={ord} sorted={!!fsort} onOrd={(o) => { setOrd(o); setFsort(null); setHole(0); }} onNext={nextMissing} cells={holeTotal - b.tally.tl.missing} events={b.tally.tl.missing} at={hole} />
            <div ref={boardRef} className={cx(s, 'lx-board', measure.wide && 'wide', marks.lensing && 'lensing')} role="grid" data-board=""
              aria-label="How much of the story is written: rows are characters, places, threads and factions; columns are what is known about each, then the story events in order"
              style={{ '--lx-cols': b.cols } as CSSProperties} onClick={onClick} onDoubleClick={onDoubleClick} onPointerMove={(e) => readAt(e.target, e.clientX)} onPointerLeave={() => hot.set(-1)}
              onFocus={(e) => readAt(e.target)} onBlur={() => hot.set(-1)}
              onScroll={(e) => { view.current = { ...view.current, top: e.currentTarget.scrollTop }; }}>
              <div className={s['lx-inner']}>
                <LoreHead b={b} m={headMarks} hot={hot} />
                <div className={s['lx-body']}>
                  <HotBand b={b} hot={hot} />
                  {[...marks.csel].map((i) => <Band key={`c${i}`} b={b} kind="csel" i={i} />)}
                  {[...marks.lit].map((i) => <Band key={`l${i}`} b={b} kind="lit" i={i} />)}
                  <LoreBody b={b} show={show} qn={qn} order={order} only={only} marks={marks.rows} tab={rowTab} />
                  {!inView.length && qn && (
                    <div role="row"><div className={s['lx-nomatch']} role="gridcell" data-role="lore-no-match">
                      <b>No character, place, thread or faction is called “{q.trim()}”{show !== 'all' ? ' in this filter' : ''}.</b>
                      <span>{marks.found.size ? `${plural(marks.found.size, 'event')} above ${marks.found.size === 1 ? 'has' : 'have'} the word in ${marks.found.size === 1 ? 'its' : 'their'} title.` : 'No story event has the word in its title.'}</span>
                      <button type="button" onClick={() => { setQ(''); setShow('all'); inputRef.current?.focus(); }}>Show everything</button>
                    </div></div>
                  )}
                </div>
              </div>
            </div>
            <LoreLegend />
          </section>
          <LoreReader p={beside} sel={sel} gone={gone} only={{ on: onlyOn, n: its.length, set: (on) => { setOnlyFor(on ? atKey : null); setHole(0); } }}
            holesBy={holesBy} onHolesBy={setHolesBy} readerRef={readerRef} />
        </div>
      </div>
      {record && <LoreRecord p={proof} r={record} heroSrc={heroSrc} onBack={leaveRecord} sliceRef={sliceRef} />}
      <div className={s.sr} aria-live="polite">{live}</div>
      <LoreSources lore={lore} cites={cites} at={sources?.at ?? null} said={sources?.said} open={!!sources} onClose={() => setSources(null)} />
    </section>
  );
}
