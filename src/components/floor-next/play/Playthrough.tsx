'use client';

/**
 * Playthrough: the plan is the game, in the order it is played. The strip is the game's own places, seen only where the
 * beats are finished; everything not built is dark. What belongs to no act runs underneath, as it does when you play.
 */
import { useState, type CSSProperties } from 'react';
import { GameImg } from '@/components/floor/plan/pictures';
import { askOf } from '@/components/floor/shell/needsYou';
import { queueOf } from '@/components/floor/hall/docket';
import { Games, type ViewProps } from '../FloorNext';
import { cellsOf, figureOf, nameOf, partsOf } from '../reading';
import { stripOf, type Name } from './strip';
import n from './play.module.css';

const WORD = { done: 'finished', part: 'begun', bad: 'did not pass', miss: 'target missed', todo: 'missing', unknown: 'not looked at' } as const;

function Names({ of, open }: { of: Name[]; open: boolean }) {
  const show = open || of.length <= 2 ? of : of.slice(0, 1);
  if (open && !of.length) return <p className={n.nil}>None tied to this act</p>;
  return <ul data-open={open || undefined}>{show.map((x) => <li key={x.name} data-l={x.lamp}>{x.name}{x.lamp && x.lamp !== 'done' && open ? <i>{WORD[x.lamp]}</i> : null}</li>)}{of.length > show.length && <li className={n.more}>and {of.length - show.length} more</li>}</ul>;
}

export function Playthrough({ game, games }: ViewProps) {
  const [open, setOpen] = useState<string | null>(null);
  const strip = stripOf(game), { columns } = strip;
  const queue = game.docket ? queueOf(game.docket, new Set()) : [];
  const least = columns.length > 4 ? 1 : 0.6, most = Math.max(...columns.map((c) => c.of));
  const width = (c: (typeof columns)[number]) => (open ? (c.id === open ? 7 : 1) : Math.max(least, (c.of / most) * 2.6));
  const rest = game.model.sums.filter((s) => !strip.used.has(s.id) && s.state !== 'not-in-genre').sort((a, b) => Number(!partsOf(a)) - Number(!partsOf(b)));
  const template = columns.map((c) => `minmax(0,${width(c).toFixed(3)}fr)`).join(' ');
  const shared = game.model.sums.filter((s) => s.shared).length;
  return (
    <div className={n.page} data-game={game.id} data-kind={strip.kind}>
      <header className={n.top}>
        <Games games={games} className={n.games} />
        {queue[0] && <a className={n.slip} href={game.entryHref(queue[0])}><b>{queue.length}</b><span>{queue.length === 1 ? 'waits' : 'wait'} for you<small>{askOf(queue[0])}</small></span></a>}
      </header>
      <h1>{strip.title}</h1>
      {strip.kind === 'steps' && <p className={n.why}>{game.l0.meta.title} has no acts written yet, so this is the order things are made in{shared > 5 ? `. ${shared} of its rooms still show the common catalogs, not its own work` : ''}.</p>}
      <section className={n.score} style={{ '--cols': template } as CSSProperties} aria-label={strip.kind === 'acts' ? 'Acts in the order they are played' : 'Steps in the order they are made'}>
        <div className={n.heads}><span />
          {columns.map((c) => <button key={c.id} type="button" aria-expanded={open === c.id} data-off={(open && open !== c.id) || undefined} onClick={() => setOpen(open === c.id ? null : c.id)}><strong>{c.label}</strong><span>{c.done} of {c.of}</span></button>)}
        </div>
        <div className={n.strip}><span />
          {columns.map((c) => {
            const lit = c.slices.filter((s) => s.lamp === 'done' || s.lamp === 'part').length;
            // A place needs room to be recognised; the rest of them show when the act is opened.
            const room = open === c.id ? 9 : Math.max(1, Math.floor(((1280 * width(c)) / columns.reduce((a, x) => a + width(x), 0)) * (lit / c.of) / 110));
            return (
              <button key={c.id} type="button" className={n.act} tabIndex={-1} aria-hidden="true" data-off={(open && open !== c.id) || undefined} onClick={() => setOpen(open === c.id ? null : c.id)}>
                {c.pics.length > 0 && lit > 0 && <span className={n.pics} style={{ width: `${(lit / c.of) * 100}%` }}>{c.pics.slice(0, room).map((p) => <span key={p.path}><GameImg src={game.pic(p.path, 760)} alt="" loading="eager" />{open === c.id && !strip.borrowed && <em>{p.name}</em>}</span>)}</span>}
                <span className={n.slices} data-bare={!c.pics.length || undefined}>{c.slices.map((s, i) => <i key={i} data-l={s.lamp} title={s.name && `${s.name}, ${WORD[s.lamp]}`} style={{ '--i': i } as CSSProperties} />)}</span>
                {strip.kind === 'acts' && !c.pics.length && c.done > 1 && !(open && open !== c.id) && <span className={n.bare}>No picture yet</span>}
              </button>
            );
          })}
        </div>
        {strip.lines.map((l) => (
          <div key={l.label} className={n.line}>
            {l.href ? <a className={n.tag} href={l.href}>{l.label}</a> : <span className={n.tag}>{l.label}</span>}
            {l.cells.map((c, i) => <div key={columns[i].id} data-off={(open && open !== columns[i].id) || undefined}>{open && open !== columns[i].id ? null : <Names of={c} open={open === columns[i].id} />}</div>)}
          </div>
        ))}
      </section>
      <section className={n.rest} aria-label="Everything else">
        <h2>{strip.kind === 'acts' ? 'With you in every act' : 'The rooms'}</h2>
        <ul>
          {rest.map((s) => {
            const cells = cellsOf(game, s);
            return (
              <li key={s.id}><a href={game.roomHref(s.id)} data-none={!cells.length || undefined}>
                <span>{nameOf(s)}</span><small>{figureOf(s)}</small>
                <span className={n.wire}>{cells.length ? (['done', 'part', 'bad', 'miss', 'todo', 'unknown'] as const).map((k) => { const c = cells.filter((x) => x.lamp === k).length; return c ? <i key={k} data-l={k} style={{ flexGrow: c }} /> : null; }) : null}</span>
              </a></li>
            );
          })}
        </ul>
      </section>
      <footer className={n.key}>
        <span><i data-l="done" />finished</span><span><i data-l="part" />begun</span>{strip.kind === 'steps' && <span><i data-l="bad" />did not pass</span>}<span><i data-l="todo" />missing</span>
        <p>One slice is one {strip.kind === 'acts' ? 'beat' : 'step'}, finished ones first.{strip.borrowed ? ` The picture is the concept you picked under ${strip.borrowed}, not the game.` : strip.kind === 'acts' ? ' The pictures are from the game.' : ''}</p>
      </footer>
    </div>
  );
}
