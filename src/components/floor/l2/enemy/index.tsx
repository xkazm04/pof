'use client';

/**
 * Enemy page: a combat sheet read left to right. How it looks (its own clip first), its attacks on a clock with the
 * damage it takes, its figures against every other enemy of the game, then how it behaves and where the player meets it.
 */
import { useState } from 'react';
import type { EnemyAppearance, EnemyItem } from '@/lib/floor/model/l2/enemy';
import type { MediaItem } from '@/lib/floor/types';
import type { DeskContext } from '../L2Page';
import { connections } from '../connections';
import { findEntry } from '../directory';
import { basis, isGif } from '../media';
import { Player, Still } from '../MediaView';
import { LinksRow, RecordHead, Section, StateFlag, asRec, plain } from '../parts';
import { Page, Panel, Sheet, splitIntro } from '../encounter/Panel';
import { AttackCard, Defence, totalOf } from './Attacks';
import { Figures } from './Figures';
import s from './enemy.module.css';

const STATUS: Readonly<Record<string, string>> = { deployed: 'Cleared for the game', in_pipeline: 'Still in production', retired: 'Retired' };

function Look({ ctx, item }: { ctx: DeskContext; item: EnemyItem }) {
  const media: MediaItem[] = item.media ?? [];
  const [at, setAt] = useState(0);
  const m = media[at];
  const links = connections(ctx.dir, asRec(item), ctx.page.key);
  const checks = item.checks ?? [];
  const done = checks.filter((c) => c.state === 'done').length;
  return (
    <div className={s.look}>
      {m ? (
        <>
          <div className={s.stage}><Player key={m.path} ctx={ctx} m={m} compact /></div>
          <div className={s.caption}><b>{basis(m)}</b>{item.mediaNote ? plain(item.mediaNote) : isGif(m) ? 'Its attack, as drawn for the game' : null}</div>
          {media.length > 1 ? (
            <div className={s.thumbs}>
              {media.map((x, i) => <button key={x.path} type="button" aria-pressed={i === at} aria-label={`Show ${basis(x)}`} title={basis(x)} onClick={() => setAt(i)}><Still ctx={ctx} m={x} frame={0} /></button>)}
            </div>
          ) : null}
        </>
      ) : <div className={s.empty}><p>{item.mediaNote ?? 'No picture or clip is registered.'}</p></div>}
      <LinksRow links={links} onOpen={ctx.open} />
      {checks.length ? (
        <Section title="Production checks" count={`${done} of ${checks.length} pass`}>
          <ul className={s.checks}>
            {[...checks].sort((a, b) => Number(a.state === 'done') - Number(b.state === 'done')).map((c) => (
              <li key={c.id}><span>{c.title}</span><StateFlag state={c.state === 'waived' ? 'partial' : c.state} label={c.state === 'done' ? 'Passes' : c.state === 'waived' ? 'Accepted as is' : 'Not yet'} />{c.note ? <small>{c.note}</small> : null}</li>
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}

const WHERE: Readonly<Record<EnemyAppearance['state'], [string, string]>> = { in: ['done', 'Meets the player'], out: ['n/a', 'Not used'], test: ['n/a', 'Developers only'] };

function Place({ ctx, a }: { ctx: DeskContext; a: EnemyAppearance }) {
  const [state, word] = WHERE[a.state];
  return (
    <div className={s.place} data-in={a.state}>
      <header><h4 aria-level={3}>{a.place}</h4><StateFlag state={state} label={word} /></header>
      <p>{a.detail}</p>
      {a.count !== undefined ? (
        <div className={s.squad}>
          <span>{a.count} of these</span>
          {(a.with ?? []).map((w) => {
            const text = `${w.count ? `${w.count} \u00D7 ` : ''}${w.name}`;
            return findEntry(ctx.dir, 'enemy', w.id) ? <button key={w.id} type="button" onClick={() => ctx.open('enemy', w.id)}>{text}</button> : <span key={w.id}>{text}</span>;
          })}
        </div>
      ) : null}
    </div>
  );
}

export default function EnemyPage({ ctx, item }: { ctx: DeskContext; item: EnemyItem }) {
  const scale = Math.max(...item.attacks.map(totalOf), 0.1);
  const meta = [item.tier !== undefined ? `Danger tier ${item.tier} of 5` : undefined, item.status ? STATUS[item.status] ?? item.status : undefined];
  const others = Math.max(0, ...item.figures.map((f) => f.others.length)) - 1;
  const { intro, rest } = splitIntro(item.subtitle);
  /* the behaviour goes where there is room: beside short lists of places, under the attacks when the places are many */
  const under = !item.defence && (item.appearances?.length ?? 0) > 3;
  const behaviour = item.traits?.length ? (
    <Section title="How it behaves">
      <dl className={s.traits}>{item.traits.map((t) => <div key={t.name}><dt>{t.name}{t.off ? <span>Switched off</span> : null}</dt><dd>{t.text}</dd></div>)}</dl>
    </Section>
  ) : null;
  return (
    <Page dataRole="l2-enemy">
      <RecordHead stamp={item.body ? `${item.body} enemy` : 'Enemy'} meta={meta} title={item.title} intro={intro} />
      <Sheet columns="minmax(248px, .82fr) minmax(0, 1.12fr) minmax(0, 1fr) minmax(0, 1.12fr)">
        <Panel title="Look" more="More checks"><Look key={ctx.page.key} ctx={ctx} item={item} /></Panel>
        <Panel title="Attacks" meta="on one clock" more="More on its attacks">
          {item.attacks.length ? item.attacks.map((a) => <AttackCard key={a.id} a={a} scale={scale} playerHp={item.playerHp} />) : <p>The game’s tables give this enemy no attack.</p>}
          {item.defence ? <Section title="Damage it takes"><Defence d={item.defence} /></Section> : under ? behaviour : null}
        </Panel>
        <Panel title="Against the others" meta={others > 0 ? `${others} other enemies` : undefined} more="More figures">
          <Figures key={ctx.page.key} id={item.l1.id} name={item.title} figures={item.figures} />
        </Panel>
        <Panel title="Where and how it fights" more="More below">
          {rest ? <p className={s.full}>{plain(rest)}</p> : null}
          <Section title="Where the player meets it">
            {item.appearances?.length
              ? <div className={s.places}>{item.appearances.map((a, i) => <Place key={i} ctx={ctx} a={a} />)}</div>
              : <p>No wave table of the game names it.</p>}
          </Section>
          {under ? null : behaviour}
        </Panel>
      </Sheet>
    </Page>
  );
}
