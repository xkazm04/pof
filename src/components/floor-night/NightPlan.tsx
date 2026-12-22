'use client';

/**
 * PROTOTYPE (2026-12-22): the Floor Plan's first layer redrawn with the design ideas of Athena's Lumen, on live data.
 * One question, its answer first; the building at night, where a lit window is a finished item; one opaque paper object,
 * the Hall, because it alone needs the owner; threads that tie a claim to its room. Read-only, one folder and one route.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { apiSource } from '@/components/floor/data/floorSource';
import { buildDocket, type Entry } from '@/components/floor/hall/docket';
import { buildPlanModel } from '@/components/floor/plan/model';
import { artResolver } from '@/components/floor/plan/symbols';
import { useGameTabs } from '@/components/floor/shell/games';
import { askOf } from '@/components/floor/shell/needsYou';
import { GameImg } from '@/components/floor/plan/pictures';
import { sizedPicture } from '@/lib/floor/routes';
import { floorHref } from '@/lib/floor/url';
import type { FloorHall, FloorL0 } from '@/lib/floor/types';
import type { PofTheme } from '@pof-std/contracts';
import { build, WING_HEAD } from './layout';
import { QUESTIONS, answer, batches, nameOf, roomsOf, waitingByRoom, type Question } from './reading';
import { Panel, RoomCell, RoomSheet } from './parts';
import n from './night.module.css';

interface Read { gameId: string; l0?: FloorL0; hall?: FloorHall; theme?: PofTheme | null; error?: string }

function useGame(gameId: string): Read {
  const [read, setRead] = useState<Read>({ gameId });
  useEffect(() => {
    let live = true;
    const put = (p: Partial<Read>) => { if (live) setRead((r) => (r.gameId === gameId ? { ...r, ...p } : { gameId, ...p })); };
    void Promise.all([apiSource.l0(gameId), apiSource.theme(gameId)]).then(([a, t]) => put(a.ok ? { l0: a.data, theme: t.ok ? t.data : null } : { error: a.error }));
    void apiSource.hall(gameId).then((h) => { if (h.ok) put({ hall: h.data }); });
    return () => { live = false; };
  }, [gameId]);
  return read.gameId === gameId ? read : { gameId };
}

const ENGINE: Readonly<Record<string, string>> = { ue5: 'Unreal Engine 5', godot: 'Godot', web: 'Web' };

interface Pt { x: number; y: number }
interface Tie { from: Pt; to: Pt; via?: Pt[] }
const curve = ({ from: a, to: b, via }: Tie) => {
  if (via) {
    // Wiring: it runs in the walls, with rounded corners, so it never crosses a room's words.
    const p = [a, ...via, b];
    return p.slice(1).reduce((d, c, i) => {
      const o = p[i], e = p[i + 2];
      if (!e) return `${d} L${c.x},${c.y}`;
      const back = Math.min(9, Math.hypot(c.x - o.x, c.y - o.y) / 2), on = Math.min(9, Math.hypot(e.x - c.x, e.y - c.y) / 2);
      const s = { x: c.x - Math.sign(c.x - o.x) * back, y: c.y - Math.sign(c.y - o.y) * back }, t = { x: c.x + Math.sign(e.x - c.x) * on, y: c.y + Math.sign(e.y - c.y) * on };
      return `${d} L${s.x},${s.y} Q${c.x},${c.y} ${t.x},${t.y}`;
    }, `M${a.x},${a.y}`);
  }
  const side = Math.abs(b.x - a.x) > Math.abs(b.y - a.y) * 1.2, k = side ? (b.x - a.x) * 0.5 : (b.y - a.y) * 0.5;
  return side ? `M${a.x},${a.y} C${a.x + k},${a.y} ${b.x - k},${b.y} ${b.x},${b.y}` : `M${a.x},${a.y} C${a.x},${a.y + k} ${b.x},${b.y - k} ${b.x},${b.y}`;
};

export function NightPlan({ gameId: first }: { gameId: string }) {
  const [gameId, setGameId] = useState(first);
  const [q, setQ] = useState<Question>('stand');
  const [picked, setPicked] = useState<string | null>(null);
  const [hover, setHover] = useState<{ rooms: string[]; key: string } | null>(null);
  const [text, setText] = useState('');
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [ties, setTies] = useState<Tie[]>([]);
  const frame = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), name = useRef<HTMLElement>(null), input = useRef<HTMLInputElement>(null);
  const { l0, hall, theme, error } = useGame(gameId);
  const tabs = useGameTabs();

  const model = useMemo(() => (l0 ? buildPlanModel(l0) : null), [l0]);
  const docket = useMemo(() => (l0 && hall ? buildDocket(hall, l0) : null), [l0, hall]);
  const waits = useMemo(() => (docket ? waitingByRoom(docket) : new Map<string, Entry[]>()), [docket]);
  const piles = useMemo(() => (docket ? batches(docket) : []), [docket]);
  const total = piles.reduce((c, b) => c + b.entries.length, 0);
  const said = useMemo(() => (model ? answer(q, model, docket) : null), [q, model, docket]);
  // On a large screen the rooms, their words and their windows grow together.
  const u = Math.min(1.7, Math.max(1, Math.min(size.w / 1047, size.h / 634)));
  const plan = useMemo(() => (model && size.w > 400 ? build(model.sums, size.w, size.h, u) : null), [model, size, u]);
  const art = useMemo(() => artResolver(theme ?? null, (p) => apiSource.mediaUrl(gameId, p)), [theme, gameId]);
  const img = useCallback((p: string) => apiSource.mediaUrl(gameId, p, { w: 72 }), [gameId]);
  const room = picked ? model?.sums.find((s) => s.id === picked) : undefined;
  const top = piles[0]?.entries[0];
  const pic = (p: string) => (p.startsWith('/') ? sizedPicture(p, 260) : apiSource.mediaUrl(gameId, p, { w: 260 }));
  const held = docket?.agentOps ?? [], short = size.h < 560;
  const working = l0?.hall.workingAgents.value ?? 0;

  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // What the owner typed lights the rooms it names.
  const word = text.trim().toLowerCase();
  const found = useMemo(() => (word.length > 1 && model ? model.sums.filter((s) => nameOf(s).toLowerCase().includes(word) || s.images.some((i) => i.name.toLowerCase().includes(word))).map((s) => s.id) : null), [word, model]);
  const lit = found ?? (hover?.rooms.length ? hover.rooms : null);

  // A thread ties the claim (the name in the headline, or the pile under the pointer) to the rooms it is about.
  const key = hover?.key, claim = said?.room, hoverRooms = hover?.rooms;
  useLayoutEffect(() => {
    const f = frame.current?.getBoundingClientRect(), st = stage.current?.getBoundingClientRect();
    const draw = (): Tie[] => {
      if (!f || !st || !plan || found) return [];
      const at = (id: string) => plan.wings.flatMap((w) => w.rooms).find((r) => r.s.id === id), ox = st.x - f.x, oy = st.y - f.y;
      if (key && hoverRooms?.length) {
        const row = frame.current?.querySelector(`[data-pile="${CSS.escape(key)}"]`)?.getBoundingClientRect();
        if (!row) return [];
        return hoverRooms.slice(0, 6).flatMap((id) => { const r = at(id); return r ? [{ from: { x: row.x - f.x, y: row.y - f.y + row.height / 2 }, to: { x: ox + r.x + r.w, y: oy + r.y + r.h / 2 } }] : []; });
      }
      const r = claim ? at(claim) : undefined, em = name.current?.getBoundingClientRect();
      if (!r || !em) return [];
      const wing = plan.wings.find((w) => w.rooms.includes(r))!;
      const from = { x: em.x - f.x + Math.min(em.width / 2, 28), y: em.bottom - f.y + 3 }, lane = Math.max(from.y + 7, oy - 5), top = oy + r.y;
      if (r.y - wing.y <= WING_HEAD + 1 && wing.y < 1) {
        const x = Math.min(Math.max(from.x, ox + r.x + 96), ox + r.x + r.w - 16);
        return [{ from, to: { x, y: top }, via: [{ x: from.x, y: lane }, { x, y: lane }] }];
      }
      // Down the open strip beside the wing, then along the wall above the room.
      const right = wing.x + wing.w - (r.x + r.w) < r.x - wing.x, edge = ox + (right ? wing.x + wing.w + 7 : wing.x - 7);
      const x = ox + (right ? r.x + r.w - 16 : r.x + 16);
      return [{ from, to: { x, y: top }, via: [{ x: from.x, y: lane }, { x: edge, y: lane }, { x: edge, y: top }] }];
    };
    setTies(draw());
  }, [plan, key, hoverRooms, claim, said, found]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.closest?.('input');
      if (e.key === 'Escape') { setPicked(null); setText(''); input.current?.blur(); return; }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      const i = ['1', '2', '3'].indexOf(e.key);
      if (i >= 0) setQ(QUESTIONS[i].id);
      if (e.key === '/') { e.preventDefault(); input.current?.focus(); }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, []);

  const open = (id: string) => { setPicked(null); setHover(null); setText(''); setGameId(id); window.history.replaceState(null, '', `?g=${id}`); };
  const pick = useCallback((id: string) => setPicked((p) => (p === id ? null : id)), []);
  const hallHref = (e: Entry) => floorHref({ gameId, at: { layer: 'hall', item: { kind: e.urlKind, id: e.id } } });
  const submit = (e: FormEvent) => { e.preventDefault(); if (found?.[0]) { setPicked(found[0]); setText(''); } };
  const over = (k: string, rooms: string[]) => ({ 'data-pile': k, onPointerEnter: () => setHover({ key: k, rooms }), onPointerLeave: () => setHover(null), onFocus: () => setHover({ key: k, rooms }), onBlur: () => setHover(null) });

  return (
    <div ref={frame} className={n.frame} data-game={gameId} data-q={q}>
      <div className={n.sky} aria-hidden="true" />
      <header className={n.bar}>
        <a className={n.brand} href={floorHref({ gameId, at: { layer: 'plan' } })} title="Back to today's Floor Plan">
          <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><path d="M9.5 21.5c-2.3 0-4-1.7-4-3.8 0-2 1.5-3.6 3.5-3.8.5-2.9 3-5 6-5 2.6 0 4.8 1.6 5.6 3.9h.4c2.6 0 4.6 2 4.6 4.4 0 2.4-2 4.3-4.6 4.3z" /><circle cx="25.2" cy="8.2" r="1.6" /><circle cx="21.8" cy="5.6" r=".9" /></svg>poof
        </a>
        <nav className={n.games} aria-label="Games">
          {tabs.map((t) => (
            <button key={t.id} type="button" aria-current={t.id === gameId || undefined} title={t.hint} onClick={() => open(t.id)}>
              {t.title}{t.waiting && t.waiting.count > 0 && <span aria-label={`${t.waiting.count} waiting`}>{t.waiting.count}</span>}
            </button>
          ))}
        </nav>
        <p className={n.meta}>{ENGINE[l0?.meta.engine ?? ''] ?? l0?.meta.engine?.replace(/\s*\(.*/, '').split(',')[0]}<span>prototype</span></p>
      </header>

      <div className={n.head}>
        <div className={n.asks} role="tablist" aria-label="Ask the building">
          {QUESTIONS.map((x) => <button key={x.id} type="button" role="tab" aria-selected={q === x.id} onClick={() => setQ(x.id)}>{x.label}</button>)}
        </div>
        <h1 aria-live="polite">{error ? `This plan could not be read: ${error}` : said ? <>{said.before}{said.name && <em ref={name}>{said.name}</em>}{said.after}.</> : 'Reading the plan'}</h1>
      </div>

      <main className={n.main}>
        <div ref={stage} className={n.plan} style={{ '--u': u } as CSSProperties} role="group" aria-label={`Floor plan of ${l0?.meta.title ?? gameId}`} key={gameId}>
          {plan?.wings.map((w) => (
            <section key={w.id} className={n.wing} style={{ left: w.x, top: w.y, width: w.w, height: w.h }} aria-label={model?.info.get(w.id)?.long ?? w.id}>
              <h2>{model?.info.get(w.id)?.label ?? w.id}<span>{w.rooms.length}</span></h2>
            </section>
          ))}
          {plan?.wings.flatMap((w) => w.rooms).map((r) => (
            <RoomCell key={r.s.id} r={r} u={u} q={q} art={art} waits={waits.get(r.s.id)?.length ?? 0} held={model?.flags.get(r.s.id)?.held ?? 0}
              lead={!lit && said?.room === r.s.id} lit={!!lit?.includes(r.s.id)} dim={!!lit && !lit.includes(r.s.id)} on={picked === r.s.id} onPick={pick} />
          ))}
          {plan && (
            <a className={n.hall} href={floorHref({ gameId, at: { layer: 'hall' } })} style={{ left: plan.hall.x, top: plan.hall.y, width: plan.hall.w, height: plan.hall.h, '--hf': `${Math.round(Math.min(150, plan.hall.h * (top?.pic ? 0.25 : 0.38)))}px` } as CSSProperties}>
              <span className={n.hallName}>The Hall</span>
              <span className={n.hallFig}>{docket ? total : ''}</span>
              <span className={n.hallWord}>{!docket ? 'Reading the queue' : total === 1 ? 'thing waits for you' : total ? 'things wait for you' : 'Nothing waits for you'}</span>
              {top && <span className={n.hallFirst}>{top.pic && plan.hall.h > 300 && <GameImg src={pic(top.pic)} alt="" vacantClass={n.vacant} />}<span>{askOf(top)}</span></span>}
              <span className={n.hallFoot}>{working ? `${working} ${working === 1 ? 'agent' : 'agents'} working` : 'No agent is working'}</span>
            </a>
          )}
        </div>
        <aside className={n.side}>
          {room ? (
            <RoomSheet s={room} waits={waits.get(room.id) ?? []} art={art} img={img} href={floorHref({ gameId, at: { layer: 'room', room: room.id } })} hallHref={hallHref} onClose={() => setPicked(null)} />
          ) : (
            <>
              <Panel title="Yours" sub={docket ? 'by the answer it needs' : 'reading'}>
                <div className={n.piles}>
                  {piles.map((b) => (
                    <a key={b.bucket} className={n.pile} href={hallHref(b.entries[0])} {...over(b.bucket, b.rooms)}>
                      <b>{b.entries.length}</b><span><strong>{b.label}</strong><small>{b.entries.length > 1 ? `First: ${b.entries[0].name}` : b.entries[0].name}</small></span>
                    </a>
                  ))}
                  {piles.length < 3 && piles.flatMap((b) => b.entries.slice(1, piles.length === 1 ? 7 : 4).map((e) => (
                    <a key={e.id} className={n.also} href={hallHref(e)} {...over(e.id, docket ? roomsOf(docket, e) : [])}>{e.name}<small>{e.sub}</small></a>
                  )))}
                  {docket && !piles.length && <p className={n.none}>Nothing waits for you in this game.</p>}
                </div>
              </Panel>
              <Panel title="With agents" sub={working ? `${working} working` : 'nobody working now'}>
                <div className={n.jobs}>
                  {held.slice(0, short ? 2 : 3).map((e) => <a key={e.id} href={hallHref(e)} {...over(e.id, e.rooms)}>{e.name}</a>)}
                  {held.length > (short ? 2 : 3) && <p className={n.none}>and {held.length - (short ? 2 : 3)} more they hold</p>}
                  {!held.length && <p className={n.none}>No open problem is with an agent.</p>}
                </div>
              </Panel>
            </>
          )}
        </aside>
      </main>

      <svg className={n.threads} aria-hidden="true">
        {ties.map((t, i) => { const d = curve(t); return <g key={`${d}-${i}`}><path d={d} pathLength={1} /><circle cx={t.from.x} cy={t.from.y} r="2.5" /><circle cx={t.to.x} cy={t.to.y} r="4" /></g>; })}
      </svg>

      <footer className={n.dock}>
        <p className={n.key}>
          <span><i data-l="done" />finished</span><span><i data-l="part" />{q === 'wrong' ? 'under way' : 'begun'}</span><span><i data-l="todo" />missing</span>{q === 'wrong' && <span><i data-l="bad" />not passed</span>}
        </p>
        <form className={n.ask} onSubmit={submit} role="search">
          <input ref={input} value={text} onChange={(e) => setText(e.target.value)} placeholder="Find a room or a thing in one" aria-label="Find a room or a thing in one" autoComplete="off" />
          <span>{found ? (found.length ? `${found.length} ${found.length === 1 ? 'room' : 'rooms'}, Enter opens` : 'no room has it') : '/'}</span>
        </form>
        <p className={n.hint}>One window is one item, or one production step.</p>
      </footer>
    </div>
  );
}
