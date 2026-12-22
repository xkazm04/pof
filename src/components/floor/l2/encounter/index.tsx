'use client';

/**
 * Encounter page. An arena reads left to right: the room to scale with the chosen wave in it, the waves on one clock,
 * how it is won and what it costs the player, then what the design rests on. A weapon chain reads: its strikes, its
 * figures beside every other chain, its own weapon's chains, and what is still to be written.
 */
import type { Arena, EncounterItem } from '@/lib/floor/model/l2/encounter';
import { count } from '../../hall/format';
import type { DeskContext } from '../L2Page';
import { connections } from '../connections';
import { findEntry } from '../directory';
import { LinksRow, RecordHead, Section, asRec, plain } from '../parts';
import { stepsStatus } from '../recordStatus';
import { StepList } from '../table/common/Rail';
import { Chain, Compare, SameWeapon, Weapons } from './Combo';
import { Page, Panel, Sheet } from './Panel';
import { Plan } from './Plan';
import { Strikes, Threat, Waves } from './Waves';
import s from './encounter.module.css';

function Rules({ a, rest }: { a: Arena; rest?: string }) {
  return (
    <>
      {rest ? <p className={s.say}>{plain(rest)}</p> : null}
      {a.win || a.lose ? (
        <Section title="How it ends">
          <div className={s.end}>{a.win ? <div><b>Win</b>{a.win}</div> : null}{a.lose ? <div data-lose=""><b>Lose</b>{a.lose}</div> : null}</div>
          {a.after ? <ul className={s.list}>{a.after.map((x) => <li key={x}>{x}</li>)}</ul> : null}
        </Section>
      ) : null}
      {a.budget ? <Section title="How hard it is"><Threat b={a.budget} /></Section> : null}
      {a.leader ? (
        <Section title="Its leader draws one of these">
          <div className={s.rolls}>{a.leader.map((l) => <div key={l.name}><header><b>{l.name}</b>{l.life ? <span>{l.life} life</span> : null}</header><p>{l.effect}</p>{l.answer ? <p>Kill first: {l.answer}.</p> : null}</div>)}</div>
        </Section>
      ) : null}
      {a.varies ? (
        <Section title="What changes each run" count={a.runs ? (a.runs === 1 ? '1 run' : `${a.runs.toLocaleString('en-US')} different runs`) : undefined}>
          <dl className={s.parts}>{a.varies.map((v) => <div key={v.name}><span aria-hidden="true">{'\u2022'}</span><dt>{v.name}</dt><dd>{count(v.ways, 'way')}</dd></div>)}</dl>
        </Section>
      ) : null}
    </>
  );
}

function Behind({ ctx, item }: { ctx: DeskContext; item: EncounterItem }) {
  const links = connections(ctx.dir, asRec(item), ctx.page.key);
  return (
    <>
      {item.conflicts?.map((c) => <div key={c} className={s.conflict} role="note"><b>Sources disagree</b>{c}</div>)}
      {item.picture ? (
        <figure className={s.picture}>
          {/* eslint-disable-next-line @next/next/no-img-element -- served as is by the picture route */}
          <img src={item.picture.url} alt={`Generated picture of ${item.title}`} />
          <figcaption>Generated picture of the place. It is not from the running game.</figcaption>
        </figure>
      ) : null}
      {links.length ? <div className={s.links}><LinksRow links={links} onOpen={ctx.open} /></div> : null}
      <StepList steps={item.steps} icon={item.icon} />
    </>
  );
}

export default function EncounterPage({ ctx, item }: { ctx: DeskContext; item: EncounterItem }) {
  const { arena: a, combo: c } = item;
  const status = stepsStatus(item.steps);
  const canOpen = (kind: string, key: string) => !!findEntry(ctx.dir, kind, key);
  if (a) {
    const bodies = a.waves.reduce((n, w) => n + w.count, 0), kinds = [...new Set(a.waves.map((w) => w.enemy))];
    const composed = [`A ${a.sideM} m square room`, a.cover.length ? `${count(a.cover.length, 'pillar')} for cover` : '', a.hazards.some((h) => h.radii && h.radii.length > 1) ? 'a fire in the middle that grows' : ''].filter(Boolean).join(', ');
    const intro = `${composed}.${bodies ? ` ${kinds.length === 1 ? count(bodies, kinds[0]) : count(bodies, 'enemy', 'enemies')} ${bodies === 1 ? 'comes' : 'come'} in ${a.waves.length === 1 ? 'one wave' : `${a.waves.length} waves`}.` : ''}`;
    return (
      <Page dataRole="l2-encounter">
        <RecordHead stamp="Arena" meta={[`${a.sideM} \u00D7 ${a.sideM} m`, a.waves.length ? count(a.waves.length, 'wave') : undefined]} title={item.title} intro={intro} status={status} />
        <Sheet columns="minmax(0, 1.42fr) minmax(0, 1.12fr) minmax(0, 1.02fr) minmax(0, .96fr)">
          <Panel title="The room" meta="to scale, north up" fixed><Plan key={ctx.page.key} arena={a} /></Panel>
          <Panel title="The waves" meta="on one clock" more="More on the waves">
            {a.waves.length ? <Waves arena={a} canOpen={canOpen} onOpen={ctx.open} /> : <p>No wave is written yet.</p>}
            {a.strikes.length ? <Section title="Their attacks"><Strikes list={a.strikes} /></Section> : null}
            {a.hazards.length ? <Section title="What the room does"><div className={s.rolls}>{a.hazards.map((h) => <div key={h.id}><b>{h.name}</b><p>{h.text}</p></div>)}</div></Section> : null}
          </Panel>
          <Panel title="Winning it" more="More rules"><Rules a={a} rest={item.subtitle} /></Panel>
          <Panel title="Behind it" more="More steps"><Behind ctx={ctx} item={item} /></Panel>
        </Sheet>
      </Page>
    );
  }
  if (c) {
    return (
      <Page dataRole="l2-encounter">
        <RecordHead stamp="Weapon chain" meta={[c.weapon]} title={item.title} intro={item.subtitle} status={status} figures={[{ label: 'Damage per second', value: c.damagePerS }, { label: 'Seconds', value: c.seconds }, { label: c.strikes.length === 1 ? 'Strike' : 'Strikes', value: c.strikes.length }]} />
        <Sheet columns="minmax(0, 1fr) minmax(0, 1.2fr) minmax(0, 1fr) minmax(0, 1.1fr)">
          <Panel title="The strikes" meta="in order" more="More strikes"><Chain c={c} /></Panel>
          <Compare key={ctx.page.key} c={c} id={item.l1.id} name={item.title} />
          <Panel title={`${c.weapon} chains`} meta="strongest first" more="More chains"><SameWeapon c={c} id={item.l1.id} onOpen={ctx.open} /><Section title="By weapon" count="the middle chain of each"><Weapons c={c} /></Section></Panel>
          <Panel title="Behind it" more="More steps"><Behind ctx={ctx} item={item} /></Panel>
        </Sheet>
      </Page>
    );
  }
  return (
    <Page dataRole="l2-encounter">
      <RecordHead stamp="Encounter" title={item.title} intro={item.subtitle} status={status} />
      <Sheet columns="minmax(0, 1fr)"><Panel title="Where it stands"><p>No layout, wave or strike is written for this encounter yet.</p><Behind ctx={ctx} item={item} /></Panel></Sheet>
    </Page>
  );
}
