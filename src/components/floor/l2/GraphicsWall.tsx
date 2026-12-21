'use client';

/**
 * Graphics: how the whole game looks. The game now as a wall of frames, one frame through its print looks laid over
 * each other, and the explored ideas as concepts, each with its own pictures side by side. Any two pictures compare.
 */
import { useState } from 'react';
import type { JsonValue } from '@/lib/floor/types';
import type { DeskContext } from './L2Page';
import { Asset, Player } from './MediaView';
import { isConcept, isGif } from './media';
import { Fields, Fold, Note, Section } from './parts';
import { Bench, Compare } from './GraphicsWallCompare';
import { rec, setsOf, text, type Graphics, type Idea, type Shot } from './GraphicsWallSets';
import s from './GraphicsWall.module.css';
import d from './L2Page.module.css';

const words = (v: JsonValue | undefined) => (Array.isArray(v) ? v.map(String) : []);

/** The theme this page is drawn in, in one sentence. */
function themeWords(item: Graphics): string | undefined {
  const a = rec(item.artStyle), art = rec(a.artSet);
  if (!text(a.label)) return undefined;
  const n = typeof art.keys === 'number' ? art.keys : 0;
  return `These pages wear the game\u2019s own theme, \u201C${text(a.label)}\u201D${n ? `, with ${n} drawn symbols for its areas` : ''}.`;
}

function About({ item }: { item: Graphics }) {
  const a = rec(item.artStyle), c = rec(item.settings), rules = words(a.locks);
  return (
    <>
      <Note>{text(a.statement) ?? null}</Note>
      <Note>{themeWords(item) ?? null}</Note>
      {rules.length ? <Section title="Rules the owner set" count={rules.length}><ul className={s.rules}>{rules.map((x) => <li key={x}>{x}</li>)}</ul></Section> : null}
      {c.playerSettings !== undefined ? <Fold title="Display options for players"><Note>{text(c.playerSettingsNote) ?? null}</Note><Fields value={c.playerSettings} /></Fold> : null}
      {c.lookProfiles !== undefined ? <Fold title="Look profiles for developers"><Fields value={c.lookProfiles} /></Fold> : null}
      <Fold title="Sources"><Fields value={a.sources ?? a.source ?? 'Not recorded'} /><Fields value={a.locksSource ?? null} /></Fold>
    </>
  );
}

export default function GraphicsWall({ ctx, item }: { ctx: DeskContext; item: Graphics }) {
  const sets = setsOf(item);
  const [idx, setIdx] = useState(0);
  const [pin, setPin] = useState<Shot | null>(null);
  const z = sets[idx] ?? sets[0];
  const choose = (x: Shot) => {
    if (pin && pin.m.path !== x.m.path) ctx.dialog(`Compare \u201C${pin.caption}\u201D and \u201C${x.caption}\u201D`, <Compare ctx={ctx} a={pin} b={x} />, 'loupe');
    else setPin(pin ? null : x);
  };
  const print = (shot: Shot, i: number, w: number, of?: string) => {
    // In a comparison a picture is named with its idea: two ideas can hold a picture of the same name.
    const x: Shot = of ? { ...shot, caption: `${of}: ${shot.caption}` } : shot;
    const held = pin?.m.path === x.m.path;
    return (
      <article key={`${x.m.path}|${i}`} className={[s.print, held ? s.held : ''].join(' ')}>
        {isGif(x.m) ? <Player ctx={ctx} m={x.m} /> : <Asset ctx={ctx} m={x.m} credit={false} w={w} first={i < 4} />}
        <div className={s.caption}>
          <b>{shot.caption}</b>
          <button type="button" className={d.action} aria-pressed={held} aria-label={held ? `Stop comparing ${x.caption}` : pin ? `Compare ${pin.caption} with ${x.caption}` : `Compare ${x.caption} with another picture`} onClick={() => choose(x)}>{held ? 'Stop' : pin ? 'With this' : 'Compare'}</button>
        </div>
      </article>
    );
  };
  const ideaRow = (x: Idea) => (
    <section key={x.id || x.name} className={s.idea}>
      <header><h2>{x.name}</h2>{x.shots.every((y) => isConcept(y.m)) ? <small>Concept</small> : null}{x.verdict ? <p>{x.verdict}</p> : null}{x.score || x.ladder ? <small>{[x.score ? `Score ${x.score}` : '', x.ladder].filter(Boolean).join(' \u00B7 ')}</small> : null}</header>
      <div className={s.ideaShots}>{x.shots.map((y, i) => print(y, i, 700, x.name))}</div>
    </section>
  );
  return (
    <div className={s.layout}>
      <header className={s.title}>
        <h1>Graphics</h1>
        {sets.length ? <nav className={s.tabs} aria-label="Sets of pictures">{sets.map((x, i) => <button key={x.name} type="button" aria-pressed={i === idx} onClick={() => setIdx(i)}>{x.name} <span>{x.count}</span></button>)}</nav> : null}
        {sets.length ? <button type="button" className={[d.textBtn, s.about].join(' ')} onClick={() => ctx.dialog('About the look', <About item={item} />)}>About the look</button> : null}
      </header>
      {!z ? (
        <div className={s.none}><div><h2>No pictures of this game yet</h2><p>Frames from the running game, looks to compare and explored directions appear here as soon as they are handed in.</p>{themeWords(item) ? <p>{themeWords(item)}</p> : null}</div></div>
      ) : (
        <div className={[s.main, z.kind === 'bench' ? s.fill : ''].join(' ')}>
          {z.note || pin ? (
            <div className={s.batch}>
              {z.note ? <p>{z.note}</p> : null}
              {pin ? <p className={s.pinned} role="status"><span>Comparing <b>{pin.caption}</b>: pick another picture.</span><button type="button" className={d.action} onClick={() => setPin(null)}>Stop</button></p> : null}
            </div>
          ) : null}
          {z.kind === 'bench' ? <Bench ctx={ctx} looks={z.ideas} /> : z.kind === 'ideas' ? z.ideas.map(ideaRow) : <div className={s.grid}>{z.ideas[0].shots.map((x, i) => print(x, i, i ? 460 : 960))}</div>}
        </div>
      )}
    </div>
  );
}
