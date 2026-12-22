'use client';

/**
 * Next answer: the plan is what your answer changes. One matter is in the light, with the evidence it has; the whole
 * building is set in words beside it, and only the rooms this answer reaches are in ink. Answers stay on this page.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { GameImg } from '@/components/floor/plan/pictures';
import { queueOf, type Entry } from '@/components/floor/hall/docket';
import { Games, type ViewProps } from '../FloorNext';
import { batches, figureOf, list, nameOf, shareOf, partsOf, waitingByRoom } from '../reading';
import { matterOf } from './matter';
import n from './answer.module.css';

const GROUPS = ['story', 'gameplay', 'core', 'equipment', 'assets'];
const GONE = 260;

export function NextAnswer({ game, games }: ViewProps) {
  const { docket, model } = game;
  const all = useMemo(() => (docket ? queueOf(docket, new Set()) : []), [docket]);
  const piles = useMemo(() => (docket ? batches(docket) : []), [docket]);
  const [done, setDone] = useState<readonly { id: string; said: string }[]>([]);
  const [at, setAt] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [peek, setPeek] = useState<string | null>(null);
  const [threads, setThreads] = useState<string[]>([]);
  const page = useRef<HTMLDivElement>(null), sheet = useRef<HTMLElement>(null), sound = useRef<HTMLAudioElement | null>(null);
  const settled = new Set(done.map((d) => d.id));
  const left = all.filter((e) => !settled.has(e.id));
  const now = left.find((e) => e.id === at) ?? left[0];
  const matter = useMemo(() => (now ? matterOf(game, now) : null), [game, now]);
  const waits = useMemo(() => (docket ? waitingByRoom(docket) : new Map<string, Entry[]>()), [docket]);
  const rooms = model.sums.filter((s) => s.state !== 'not-in-genre');
  const groups = [...GROUPS, ...model.order.filter((g) => !GROUPS.includes(g))].flatMap((g) => { const of = rooms.filter((s) => s.group === g); return of.length ? [{ id: g, label: model.info.get(g)?.label ?? g, of }] : []; });
  // What this answer reaches: its own rooms, then the rooms of the questions it opens.
  const own = new Set(matter?.rooms), next = new Set(matter?.opens.flatMap((e) => e.rooms).filter((r) => !own.has(r)));
  const seen = peek ? waits.get(peek) : undefined;
  const reach = [...own].join();

  const say = (said: string) => { if (!now || leaving) return; const id = now.id; sound.current?.pause(); setLeaving(true); setTimeout(() => { setDone((d) => [...d, { id, said }]); setAt(null); setLeaving(false); }, GONE); };
  const later = () => { if (now) { const i = left.indexOf(now); setAt(left[(i + 1) % left.length].id); } };
  const back = () => { const last = done.at(-1); if (last) { setDone(done.slice(0, -1)); setAt(last.id); } };
  const act = useRef({ say, later, back, matter });
  useEffect(() => { act.current = { say, later, back, matter }; });
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement | null)?.closest?.('input,textarea')) return;
      const { say, later, back, matter } = act.current, k = e.key.toLowerCase();
      if (k === 'y' && matter && !matter.options.length) say(matter.yes);
      else if (k === 'n' && matter) say(matter.no);
      else if (k === 'l' || k === 'arrowright') later();
      else if (k === 'u') back();
      else if (matter?.options.length && /^[a-d]$/.test(k)) { const o = matter.options['abcd'.indexOf(k)]; if (o) say(`Picked ${o.title}`); }
    };
    window.addEventListener('keydown', down);
    return () => { window.removeEventListener('keydown', down); sound.current?.pause(); };
  }, []);

  useLayoutEffect(() => {
    const draw = () => {
      const p = page.current?.getBoundingClientRect(), s = sheet.current?.getBoundingClientRect();
      if (!p || !s) return;
      setThreads(reach.split(',').filter(Boolean).flatMap((id) => {
        const r = page.current?.querySelector(`[data-room="${CSS.escape(id)}"]`)?.getBoundingClientRect();
        if (!r) return [];
        const x1 = s.right - p.x, y1 = Math.min(s.bottom - 40, Math.max(s.top + 40, r.y + r.height / 2)) - p.y, x2 = r.x - p.x - 6, y2 = r.y - p.y + 12, k = Math.max(16, (x2 - x1) * 0.5);
        return [`M${x1},${y1} C${x1 + k},${y1} ${x2 - k},${y2} ${x2},${y2}`];
      }));
    };
    draw();
    const ro = new ResizeObserver(draw);
    if (page.current) ro.observe(page.current);
    if (sheet.current) ro.observe(sheet.current);
    return () => ro.disconnect();
  }, [reach]);

  const play = (path: string) => { sound.current?.pause(); const a = new Audio(game.pic(path, 0).replace(/&w=\d+/, '')); sound.current = a; void a.play().catch(() => undefined); };
  const pics = matter?.options.some((o) => o.pic);

  return (
    <div ref={page} className={n.page} data-game={game.id}>
      <header className={n.top}>
        <Games games={games} className={n.games} />
        <ol className={n.queue} aria-label={`${left.length} things wait for you`}>
          {piles.map((p) => {
            const open = p.entries.filter((e) => !settled.has(e.id)).length;
            return (
              <li key={p.bucket} data-on={p.entries.some((e) => e.id === now?.id) || undefined}>
                <span>{open} {p.label}</span>
                <div>{p.entries.map((e) => <button key={e.id} type="button" title={e.name} aria-label={e.name} data-done={settled.has(e.id) || undefined} aria-current={e.id === now?.id || undefined} disabled={settled.has(e.id)} onClick={() => setAt(e.id)} />)}</div>
              </li>
            );
          })}
        </ol>
      </header>

      <main ref={sheet} className={n.sheet} data-leaving={leaving || undefined} data-pics={pics || undefined}>
        {matter && now ? (
          <div key={now.id} className={n.matter}>
            <h1>{matter.question}</h1>
            {matter.lead && <p className={n.lead}>{matter.lead}</p>}
            {matter.answer && <p className={n.said} data-long={matter.answer.length > 330 || undefined}>{matter.answer}</p>}
            {matter.against && <div className={n.against}><h2>{matter.against.what}</h2><p>{matter.against.text}</p></div>}
            {matter.fails.length > 0 && <ul className={n.fails}>{matter.fails.map((f, i) => <li key={`${f.what}-${i}`}><span>{f.what}</span>{f.score !== undefined && <><i style={{ '--s': `${f.score}%` } as CSSProperties} /><b>{f.score}</b></>}</li>)}{matter.more > 0 && <li><span>and {matter.more} more</span></li>}</ul>}
            {matter.takes.length > 0 && <ul className={n.takes}>{matter.takes.map((t) => <li key={t.id}><button type="button" onClick={() => t.audio && play(t.audio.path)}><svg viewBox="0 0 12 14" width="12" height="14" aria-hidden="true"><path d="M1 1l10 6-10 6z" /></svg>{t.label}{t.line && <small>placeholder</small>}</button></li>)}</ul>}
            {matter.options.length > 0 && (
              <ul className={n.options} data-pics={pics || undefined}>
                {matter.options.map((o, i) => <li key={o.id}><button type="button" onClick={() => say(`Picked ${o.title}`)}>{o.pic && <GameImg src={game.pic(o.pic, 380)} alt="" loading="eager" />}<strong>{o.title.length > 1 ? o.title : `Option ${o.title}`}{o.recommended && <small>the agent would take this</small>}</strong>{o.text && <span>{o.text}</span>}<kbd>{'ABCD'[i]}</kbd></button></li>)}
              </ul>
            )}
            <div className={n.act}>
              {!matter.options.length && <button type="button" className={n.yes} onClick={() => say(matter.yes)}>{matter.yes}<kbd>Y</kbd></button>}
              <button type="button" onClick={() => say(matter.no)}>{matter.no}<kbd>N</kbd></button>
              <button type="button" onClick={later}>Later<kbd>L</kbd></button>
              <a href={game.entryHref(now)}>See the whole record</a>
            </div>
          </div>
        ) : (
          <div className={n.matter}><h1>{docket ? (done.length ? 'That was all of it.' : 'Nothing waits for you.') : 'Reading what waits for you.'}</h1>{docket && <p className={n.said}>The building beside this page is with the agents now.</p>}</div>
        )}
        <p className={n.trial}>{done.length ? <><span>{done.at(-1)!.said}.</span> <button type="button" onClick={back}>Take it back</button> {done.length} answered on this page only; nothing is saved.</> : 'This is a trial: answers stay on this page and nothing is saved.'}</p>
      </main>

      <aside className={n.plan} aria-label="The plan">
        <p className={n.reach}>
          {peek ? (seen?.length ? <><b>{nameOf(rooms.find((s) => s.id === peek)!)}</b> waits on {seen.filter((e) => !settled.has(e.id)).length} answers from you.</> : <><b>{nameOf(rooms.find((s) => s.id === peek)!)}</b> needs nothing from you.</>)
            : matter?.needs.length ? <>First needs your answer on {matter.needs.map((e, i) => <span key={e.id}>{i > 0 && ' and '}<button type="button" onClick={() => setAt(e.id)}>{e.name.toLowerCase()}</button></span>)}.</>
              : matter?.opens.length ? <>Your answer opens {matter.opens.map((e, i) => <span key={e.id}>{i > 0 && (i === matter.opens.length - 1 ? ' and ' : ', ')}<button type="button" onClick={() => setAt(e.id)}>{e.name.toLowerCase()}</button></span>)}.</>
                : own.size ? (own.size > 3 ? `Your answer settles this for ${own.size} rooms.` : <>Your answer settles this for <b>{list([...own].flatMap((id) => { const s = rooms.find((x) => x.id === id); return s ? [nameOf(s)] : []; }))}</b>.</>) : now ? 'No room on the plan is tied to this one.' : ''}
        </p>
        <div className={n.groups} data-dense={rooms.length > 32 || undefined}>
          {groups.map((g) => (
            <section key={g.id}>
              <h2>{g.label}</h2>
              <ul>{g.of.map((s) => {
                const w = (waits.get(s.id) ?? []).filter((e) => !settled.has(e.id)).length;
                return <li key={s.id}><a data-room={s.id} href={game.roomHref(s.id)} data-own={own.has(s.id) || undefined} data-next={next.has(s.id) || undefined} data-clear={(!w && waits.has(s.id)) || undefined} onPointerEnter={() => setPeek(s.id)} onPointerLeave={() => setPeek(null)} onFocus={() => setPeek(s.id)} onBlur={() => setPeek(null)}>
                  <span>{nameOf(s)}</span><small>{figureOf(s)}</small>{partsOf(s) > 0 && <i style={{ '--s': `${shareOf(s) * 100}%` } as CSSProperties} />}
                </a></li>;
              })}</ul>
            </section>
          ))}
        </div>
      </aside>
      <svg className={n.threads} aria-hidden="true">{!leaving && threads.map((d) => <path key={d} d={d} pathLength={1} />)}</svg>
    </div>
  );
}
