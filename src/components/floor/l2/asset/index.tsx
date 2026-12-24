'use client';

/**
 * The Desk surface of an `asset` record (props, vehicles, HUD, effects, store art, poses): a page for looking. The
 * picture lies on an inspection bench with the files that belong to it; beside it what is known, what nobody measured
 * and which project files name it. The bench's line-up shows the rest of the collection at one scale.
 */
import { useState } from 'react';
import type { AssetItem } from '@/lib/floor/model/l2/asset';
import type { DeskContext } from '../L2Page';
import { connections } from '../connections';
import { Show } from '../show';
import { ProofButton } from '../proof/ProofButton';
import { LinksRow, RecordHead, ScrollBox, Section, StateLine, asRec, type StatItem } from '../parts';
import { Bench } from './Bench';
import type { Ground } from './Stage';
import { USE_WORD, checkReason, dayWords, noUse, pixels } from './words';
import { fileSize } from '../media';
import s from './Asset.module.css';

const USES = 8;

/** The ground is a habit of the person looking, so it survives moving to the next record. */
let lastGround: Ground | null = null;

export default function AssetPage({ ctx, item }: { ctx: DeskContext; item: AssetItem }) {
  const p = item.picture;
  const [ground, setGround] = useState<Ground>(() => lastGround ?? (p?.alpha === false ? 'paper' : 'checker'));
  const files = (item.sets ?? []).filter((x) => x.key !== 'folder' && x.key !== 'frames').reduce((n, x) => n + x.pictures.length, 0);
  const figures: StatItem[] = [
    ...(p && pixels(p) ? [{ label: 'Pixels', value: pixels(p) }] : []),
    ...(p ? [{ label: p.format ? `${p.format} file` : 'File size', value: fileSize(p.bytes) }] : []),
    ...(files > 1 ? [{ label: 'Related files', value: files }] : []),
  ];
  const measured = item.checks.find((c) => c.measured);
  return (
    <div className={s.page} data-role="asset-page">
      <RecordHead stamp={item.collection.label} meta={[item.act?.label]} title={item.title} intro={item.note} figures={figures} status={{ state: item.state ?? 'unknown', ...(measured?.why ? { why: measured.why } : {}) }} />
      <div className={s.work}>
        {item.show && !p ? <div className={s.only}><Show ctx={ctx} items={item.show} /></div> : <Bench ctx={ctx} item={item} ground={ground} onGround={(g) => { lastGround = g; setGround(g); }} />}
        <section className={s.facts} aria-label="Facts"><ScrollBox name="What is known about it"><Facts ctx={ctx} item={item} /></ScrollBox></section>
      </div>
    </div>
  );
}

function Facts({ ctx, item }: { ctx: DeskContext; item: AssetItem }) {
  const links = connections(ctx.dir, asRec(item), ctx.page.key);
  const uses = item.uses ?? [];
  const kept = item.picture?.kept;
  return (
    <div className={s.factsIn}>
      {item.named ? (
        <p className={s.kept} role="note">
          <b>{kept ? 'You are looking at a kept copy' : 'No picture to show'}</b>
          {kept ? `The game\u2019s own file was moved or deleted. Poof kept this copy of it${item.picture?.at ? `, dated ${dayWords(item.picture.at)}` : ''}.` : 'The picture this item names was moved or deleted in the game, and Poof kept no copy.'}
        </p>
      ) : null}
      {item.instead ? <p className={s.kept} role="note"><b>No picture of its own</b>{item.instead}</p> : null}
      {item.show && item.picture ? <Section title="In 3D and in motion"><Show ctx={ctx} items={item.show} /></Section> : null}
      <Section title="How far it is">
        {item.checks.map((c) => <StateLine key={c.label} name={c.label} state={c.state}>{checkReason(item, c)}</StateLine>)}
        <ProofButton ctx={ctx} open={item.open} />
      </Section>
      {item.uses ? (
        <Section title="Named in the project" count={uses.length || undefined} dataRole="asset-uses">
          {uses.length ? (
            <ul className={s.uses}>{uses.slice(0, USES).map((u) => <li key={u.path}>{u.name}<span>{USE_WORD[u.kind]}</span></li>)}</ul>
          ) : <p className={s.quiet}>{noUse(item)}</p>}
          {uses.length > USES ? <p className={s.quiet}>{uses.length - USES} more under Sources.</p> : null}
        </Section>
      ) : item.usesState ? (
        <Section title="Named in the project" dataRole="asset-uses">
          <p className={s.quiet} role="status">{item.usesState === 'measuring' ? 'The project is being searched for this file name.' : `The project was not searched for this file name. ${item.usesWhy ?? ''}`.trim()}</p>
        </Section>
      ) : null}
      {item.framesState ? <p className={s.quiet} role="status">{item.framesState === 'measuring' ? 'Looking for separate drawings inside the file.' : 'The file could not be checked for separate drawings.'}</p> : null}
      {links.length ? <Section title="Connected"><LinksRow links={links} onOpen={ctx.open} /></Section> : null}
    </div>
  );
}
