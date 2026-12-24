'use client';

/**
 * Enemy page: a combat sheet read left to right. How it looks (its own clip first), its attacks on a clock with the
 * damage it takes, its figures against every other enemy of the game, then how it behaves and where the player meets it.
 */
import { useState } from 'react';
import type { EnemyAppearance, EnemyItem } from '@/lib/floor/model/l2/enemy';
import type { MediaItem } from '@/lib/floor/types';
import { Tooltip } from '@/components/ui/Tooltip';
import { count } from '../../hall/format';
import type { DeskContext } from '../L2Page';
import { connections } from '../connections';
import { findEntry } from '../directory';
import { basis, cap, compact, isGif } from '../media';
import { Player, Still } from '../MediaView';
import { LinksRow, RecordHead, Section, asRec, plain } from '../parts';
import Production from '../Production';
import { Page, Panel, Sheet, splitIntro } from '../encounter/Panel';
import type { HeadStatus } from '../recordStatus';
import { AttackCard, Defence, totalOf } from './Attacks';
import { Figures } from './Figures';
import s from './enemy.module.css';
import { OnCombatLab } from '../../combat/OnCombatLab';
import d from '../L2Page.module.css';

const STATUS: Readonly<Record<string, string>> = { deployed: 'Cleared for the game', in_pipeline: 'Still in production', retired: 'Retired' };

function Look({ ctx, item }: { ctx: DeskContext; item: EnemyItem }) {
  const media: MediaItem[] = item.media ?? [];
  const [at, setAt] = useState(0);
  const m = media[at];
  const links = connections(ctx.dir, asRec(item), ctx.page.key);
  return (
    <div className={s.look}>
      {m ? (
        <>
          <div className={s.stage}><Player key={m.path} ctx={ctx} m={m} compact /></div>
          <div className={s.caption}><b>{basis(m)}</b>{item.mediaNote ? plain(item.mediaNote) : isGif(m) ? 'Its attack, as drawn for the game' : null}</div>
          {media.length > 1 ? (
            <div className={s.thumbs}>
              {media.map((x, i) => <Tooltip key={x.path} content={plain(cap(compact(x.label)))}><button type="button" aria-pressed={i === at} aria-label={`Show ${plain(cap(compact(x.label)))}`} onClick={() => setAt(i)}><Still ctx={ctx} m={x} frame={0} w={120} /></button></Tooltip>)}
            </div>
          ) : null}
        </>
      ) : <div className={s.empty}><p>{item.mediaNote ?? 'No picture or clip is registered.'}</p></div>}
      <LinksRow links={links} onOpen={ctx.open} />
      <Production steps={[...(item.checks ?? [])].sort((a, b) => Number(a.state === 'done') - Number(b.state === 'done')).map((c) => ({ name: c.title, state: c.state, reason: c.note }))} />
    </div>
  );
}

/** Where an enemy stands is a fact, not progress: no state's mark. */
const WHERE: Readonly<Record<EnemyAppearance['state'], string>> = { in: 'Meets the player', out: 'Not used', test: 'Developers only' };

function Place({ ctx, a }: { ctx: DeskContext; a: EnemyAppearance }) {
  return (
    <div className={s.place} data-in={a.state}>
      <header><h4 aria-level={3}>{a.place}</h4><span className={s.where}>{WHERE[a.state]}</span></header>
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

/** The heading's state: the register's checks, counted where they are read (`read/l2/enemyChecks`). */
function statusOf({ coverage: c }: EnemyItem): HeadStatus | undefined {
  if (!c) return undefined;
  const waived = c.total - c.done;
  const why = c.next || !waived ? undefined : `${waived === 1 ? 'One step was' : `${waived} steps were`} accepted without a pass.`;
  return { state: c.state, done: c.done, of: c.total, ...(c.next ? { next: { name: c.next.title, ...(c.next.reason ? { why: c.next.reason } : {}) } } : {}), ...(why ? { why } : {}) };
}

export default function EnemyPage({ ctx, item }: { ctx: DeskContext; item: EnemyItem }) {
  const scale = Math.max(...item.attacks.map(totalOf), 0.1);
  const placed = item.appearances?.some((a) => a.state === 'in');
  const meta = [item.tier !== undefined ? `Danger tier ${item.tier} of 5` : undefined, item.status ? STATUS[item.status] ?? item.status : undefined, placed ? undefined : 'Not placed anywhere'];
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
      <RecordHead stamp={item.body ? `${item.body} enemy` : 'Enemy'} meta={meta} title={item.title} intro={intro} status={statusOf(item)}>
        <OnCombatLab source={ctx.source} gameId={ctx.gameId} page={{ kind: 'enemy', key: ctx.page.key }} className={d.textBtn} />
      </RecordHead>
      <Sheet columns="minmax(248px, .82fr) minmax(0, 1.12fr) minmax(0, 1fr) minmax(0, 1.12fr)">
        <Panel title="Look" more="More checks"><Look key={ctx.page.key} ctx={ctx} item={item} /></Panel>
        <Panel title="Attacks" meta="on one clock" more="More on its attacks">
          {item.attacks.length ? item.attacks.map((a) => <AttackCard key={a.id} a={a} scale={scale} playerHp={item.playerHp} />) : <p>The game’s tables give this enemy no attack.</p>}
          {item.defence ? <Section title="Damage it takes"><Defence d={item.defence} /></Section> : under ? behaviour : null}
        </Panel>
        <Panel title="Against the others" meta={others > 0 ? count(others, 'other enemy', 'other enemies') : undefined} more="More figures">
          <Figures key={ctx.page.key} id={item.l1.id} name={item.title} figures={item.figures} short={item.attacks.some((a) => a.short)} />
        </Panel>
        <Panel title="Where and how it fights" more="More on its fights">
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
