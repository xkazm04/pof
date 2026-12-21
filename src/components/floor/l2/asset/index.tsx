'use client';

/**
 * The Desk surface of an `asset` record (props, vehicles, HUD, effects, store art, poses): a page for looking. The
 * picture lies on an inspection bench with the files that belong to it; beside it what is known, what nobody measured
 * and which project files name it; below it the rest of its collection, to compare scale and style.
 */
import { useEffect, useRef, useState } from 'react';
import type { AssetItem } from '@/lib/floor/model/l2/asset';
import type { DeskContext } from '../L2Page';
import { connections } from '../connections';
import { LinksRow, RecordHead, ScrollBox, Section, StateLine, asRec, type StatItem } from '../parts';
import { Bench } from './Bench';
import type { Ground } from './Stage';
import { USE_WORD, checkReason, dayWords, fileSize, pixels } from './words';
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
        <Bench ctx={ctx} item={item} ground={ground} onGround={(g) => { lastGround = g; setGround(g); }} />
        <section className={s.facts} aria-label="What is known about it"><ScrollBox><Facts ctx={ctx} item={item} /></ScrollBox></section>
      </div>
      <Film ctx={ctx} item={item} ground={ground} />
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
      <Section title="How far it is">
        {item.checks.map((c) => <StateLine key={c.label} name={c.label} state={c.state}>{checkReason(item, c)}</StateLine>)}
      </Section>
      {item.uses ? (
        <Section title="Named in the project" count={uses.length || undefined} dataRole="asset-uses">
          {uses.length ? (
            <ul className={s.uses}>{uses.slice(0, USES).map((u) => <li key={u.path} title={u.path}>{u.name}<span>{USE_WORD[u.kind]}</span></li>)}</ul>
          ) : <p className={s.quiet}>No project file writes this file name out. The game may build the name while it runs, so this does not prove the picture is unused.</p>}
          {uses.length > USES ? <p className={s.quiet}>{uses.length - USES} more under Sources.</p> : null}
        </Section>
      ) : null}
      {links.length ? <Section title="Connected"><LinksRow links={links} onOpen={ctx.open} /></Section> : null}
    </div>
  );
}

/** The collection as a strip; the open record is marked and brought into view. */
function Film({ ctx, item, ground }: { ctx: DeskContext; item: AssetItem; ground: Ground }) {
  const here = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = list.current;
    const b = here.current;
    if (el && b) el.scrollLeft = b.offsetLeft - el.offsetLeft - (el.clientWidth - b.offsetWidth) / 2;
  }, []);
  if (item.siblings.length < 2) return <span hidden />;
  return (
    <section className={s.film} aria-label={`${item.collection.label}, the whole collection`} data-role="asset-film">
      <header><h2>{item.collection.label}</h2><span>{item.siblings.length}</span></header>
      <ol ref={list}>
        {item.siblings.map((x) => (
          <li key={x.key}>
            <button type="button" ref={x.key === ctx.page.key ? here : undefined} aria-current={x.key === ctx.page.key || undefined} onClick={() => ctx.open('asset', x.key)}>
              {/* A thumbnail of the game's own file, served as it is. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {x.picture ? <i data-ground={ground}><img src={ctx.media(x.picture.path, { w: 104 })} alt="" loading="lazy" draggable={false} /></i> : <i data-none="">No picture</i>}
              <span>{x.name}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
