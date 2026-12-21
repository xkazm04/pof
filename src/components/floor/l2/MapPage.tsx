'use client';

/**
 * The zone and boss-arena page (owner round B2, prototype `atlas.js` `page`, `census`, `side`, `measures`, `sectors`,
 * `places`, `progress`, `sourcesFold`): the map piece beside the location notes rendered as Markdown, "Size & measures"
 * as labelled rows that say what each figure means, the counts along the bottom (Unknown where nothing counts them),
 * and the place's own development. An arena shows only itself.
 */
import { useState } from 'react';
import type { FloorL2Item, JsonValue, MediaItem } from '@/lib/floor/types';
import { Markdown } from '@/components/floor/md/Markdown';
import { Icon } from '../media/Icon';
import type { DeskContext } from './L2Page';
import { recordTitle } from './L2Page';
import { connections } from './connections';
import { findEntry } from './directory';
import { Asset, Still } from './MediaView';
import MapPiece from './MapPiece';
import { measures, sizeText, surveyOf, num, zoneName } from './mapGeometry';
import { basis, isConcept, pictures } from './media';
import { Fold, Heading, Note, StateFlag, XLink, asRec, human, plain } from './parts';
import s from './MapPage.module.css';
import d from './L2Page.module.css';

type Zone = Extract<FloorL2Item, { kind: 'zone' }>;
type R = Record<string, JsonValue>;
const rec = (v: JsonValue | undefined): R => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const text = (v: JsonValue | undefined): string | undefined => (typeof v === 'string' && v ? v : typeof v === 'number' ? String(v) : undefined);

/** A picture of the place in play (filmed in the running game): a slice of play, not the place. */
const inPlay = (m: MediaItem) => m.kind === 'ingame' && /\/zone\//.test(m.path);

function word(m: MediaItem, all: MediaItem[]): string {
  if (isConcept(m)) return 'Concept';
  if (m.kind === 'map') return 'Map';
  if (inPlay(m)) { const p = all.filter(inPlay); return p.length > 1 ? `In play ${p.indexOf(m) + 1}` : 'In play'; }
  return /icon/i.test(m.label) ? 'Icon' : 'Picture';
}

function Census({ ctx, item }: { ctx: DeskContext; item: Zone }) {
  return (
    <div className={s.census}>
      {Object.entries(item.counts).map(([k, o]) => (
        <button
          key={k}
          type="button"
          title={[o.note, o.source].filter(Boolean).join('\n') || human(k)}
          onClick={() => ctx.dialog(`${recordTitle(ctx.page)} · ${human(k)}`, <><Heading>{o.value === undefined ? 'Unknown' : `${o.value} ${o.unit ?? human(k)}`}</Heading><Note>{o.note ?? null}</Note><Note>{o.source ?? null}</Note></>)}
        >
          <small>{k === 'quests' && o.unit ? human(o.unit) : human(k)} <Icon name="info" size={13} /></small>
          <b className={o.value === undefined ? s.uncounted : undefined}>{o.value === undefined ? 'Unknown' : String(o.value)}</b>
        </button>
      ))}
    </div>
  );
}

function Measures({ item }: { item: Zone }) {
  const m = measures(asRec(item));
  return (
    <section className={s.measure}>
      <h3 className={d.sub}>Size &amp; measures</h3>
      <div className={s.figure}><b className={m.figure === 'Unknown' ? s.uncounted : undefined}>{m.figure}</b>{m.sub ? <small>{plain(m.sub)}</small> : null}</div>
      {m.rows.length ? (
        <dl className={s.mrows}>
          {m.rows.map((r) => (
            <div key={r.label}>
              <dt>{r.label}</dt>
              <dd>
                {r.bars ? <span className={s.bars}>{r.bars.map((b) => <span key={b.k}><em>{human(b.k)}</em><i style={{ ['--v' as string]: b.v }} /><b>{b.text}</b></span>)}</span> : r.value}
                {r.mean ? <small>{r.mean}</small> : null}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </section>
  );
}

function Side({ ctx, item, setLit }: { ctx: DeskContext; item: Zone; setLit: (i: number | null) => void }) {
  const [more, setMore] = useState(false);
  const meta = item.meta, map = item.map as R, dev = rec((item as R).development);
  const lore = text(meta.lore);
  const links = connections(ctx.dir, asRec(item), ctx.page.key);
  const sectors = Array.isArray(map.sectors) ? map.sectors.map(rec) : [];
  const places = (Array.isArray(meta.places) ? meta.places.map(rec) : []).filter((p) => p.doc);
  const parts = (Array.isArray((item as R).parts) ? ((item as R).parts as JsonValue[]) : Array.isArray(dev.parts) ? (dev.parts as JsonValue[]) : []).map(rec);
  const isArena = /arena/i.test(item.l1.node);
  const hi = Array.isArray(map.highlight) ? map.highlight.map(String) : [];
  const done = parts.filter((p) => p.state === 'done').length;
  const sources = ([['Lore', text(meta.loreSource) ?? text(meta.source)], ['Size', item.size.source], ['Layout', text(map.source)], ['Origin', text(map.origin)], ['Layout note', text(map.note)], ['Development', text(dev.source) ?? text((item as R).partsSource)]] as [string, string | undefined][]).filter((x) => x[1]);
  const sv = surveyOf(item.survey);
  if (sv) sources.push(['Survey capture', [sv.file, sv.scene, sv.capturedAt, sv.commit && `commit ${sv.commit}`].filter(Boolean).join(' · ')]);
  return (
    <aside className={s.side}>
      <section className={[s.about, more ? s.open : ''].join(' ')}>
        {text((item as R).inconsistency) ? <div className={d.warning}>{text((item as R).inconsistency)}</div> : null}
        {lore && lore.length > 300 ? <><div className={s.clamp}><Markdown text={lore} dataRole="l2-map-notes" /></div><button type="button" className={[d.textBtn, s.more].join(' ')} onClick={() => setMore(!more)}>{more ? 'Show less' : 'Read all'}</button></> : <Markdown text={lore} dataRole="l2-map-notes" />}
        {text(meta.loreSource) ? <small className={s.srcLine}>Source · {plain(String(meta.loreSource))}</small> : null}
        {text(meta.look) ? <small className={s.srcLine}>{plain(String(meta.look))}</small> : null}
      </section>
      {links.length ? <div className={d.btnLine}>{links.map((l) => <XLink key={`${l.entry.kind}:${l.entry.key}`} name={l.entry.name} sub={l.desc} image={l.entry.image} icon={l.entry.kind === 'questmap' ? 'book' : 'file'} onClick={() => ctx.open(l.entry.kind, l.entry.key)} />)}</div> : null}
      <Measures item={item} />
      {sectors.length ? (
        <section>
          <h3 className={d.sub}>Sectors</h3>
          <div className={s.places}>
            {sectors.map((a, i) => (
              <button key={i} type="button" className={s.place} onPointerEnter={() => setLit(i)} onPointerLeave={() => setLit(null)} onFocus={() => setLit(i)} onBlur={() => setLit(null)}>
                <b><span className={s.tag}>{text(a.id)}</span> {text(a.label) ?? text(a.id)}</b>
                <Markdown text={text(a.terrain)} compact />
                {text(a.role) ? <small>{text(a.role)}</small> : null}
              </button>
            ))}
          </div>
        </section>
      ) : null}
      {places.length ? (
        <section>
          <h3 className={d.sub}>Places in this part</h3>
          <div className={s.places}>{places.map((p, i) => <div key={i} className={s.place}><b>{human(text(p.id) ?? '')}</b><Markdown text={text(p.doc)} compact />{text(p.rule) ? <small>Placed by rule {text(p.rule)}</small> : null}</div>)}</div>
        </section>
      ) : null}
      {isArena || hi.length || !parts.length ? (
        dev.state || item.state || dev.note ? (
          <section><h3 className={d.sub}>Development</h3><div className={s.devOne}><StateFlag state={text(dev.state) ?? item.state} />{text(dev.note) ? <Markdown text={text(dev.note)} compact /> : null}</div></section>
        ) : null
      ) : (
        <section>
          <Note>{text(dev.note) ?? null}</Note>
          <div className={s.devHead}>{(item as R).partsNote ? 'Production steps' : 'Story beats'} <b>{done} / {parts.length} done</b></div>
          <div className={s.devBand}>{parts.map((p, i) => { const st = text(p.state) ?? 'unknown'; return <span key={i} data-s={st} title={`${text(p.label) ?? text(p.id)} · ${st}`}>{({ done: '\u2713', todo: '\u25CB', missing: '\u00D7', partial: '\u25D0' } as Record<string, string>)[st] ?? '?'}</span>; })}</div>
          <div className={s.devList}>
            {parts.map((p, i) => {
              const id = text(p.id) ?? '';
              const q = findEntry(ctx.dir, 'questmap', `act:${text(meta.act) ?? ''}`);
              const go = id.startsWith('beat:') && q ? () => ctx.open('questmap', q.key) : undefined;
              const inner = <><span>{text(p.label) ?? id}{go ? ' \u2197' : ''}{text(p.note) ? <small>{plain(String(p.note))}</small> : null}</span><StateFlag state={text(p.state)} /></>;
              return go ? <button key={i} type="button" onClick={go}>{inner}</button> : <div key={i}>{inner}</div>;
            })}
          </div>
          <Note>{text((item as R).partsNote) ?? text((item as R).partsSource) ?? null}</Note>
        </section>
      )}
      {sources.length ? <Fold title="Sources"><dl className={[s.mrows, s.src].join(' ')}>{sources.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{plain(String(v))}</dd></div>)}</dl></Fold> : null}
    </aside>
  );
}

export default function MapPage({ ctx, item }: { ctx: DeskContext; item: Zone }) {
  const med = pictures(item);
  const none = item.map.kind === 'none';
  const [capture, setCapture] = useState<number | null>(none && med.length ? 0 : null);
  const [showMarks, setShowMarks] = useState(true);
  const [lit, setLit] = useState<number | null>(null);
  const cur = capture !== null ? med[capture] : null;
  const sv = surveyOf(item.survey);
  const hi = Array.isArray((item.map as R).highlight) ? ((item.map as R).highlight as JsonValue[]).map(String) : [];
  const sq = Array.isArray(item.size.value) && item.size.unit === 'm' ? Number(item.size.value[0]) * Number(item.size.value[1]) : 0;
  const area = !sq ? '' : sq >= 1e6 ? `${num(sq / 1e6)} km²` : `${num(sq)} m²`;
  const range = text(item.meta.levelRange) ? `Level ${text(item.meta.levelRange)}` : text(item.meta.act) ? human(String(item.meta.act)) : '';
  const boss = text(item.meta.boss) ? findEntry(ctx.dir, 'character', String(item.meta.boss))?.name ?? human(String(item.meta.boss)) : undefined;
  const main = cur ? (
    <div className={s.pinUp}>
      <Asset ctx={ctx} m={cur} credit={false} />
      <div className={s.pinCap}><b>{isConcept(cur) ? 'Concept art · not the game' : cur.kind === 'map' ? 'Zone map from the game' : inPlay(cur) ? 'In play · a frame from the running game, not a survey' : basis(cur)}</b> {plain(cur.label)}</div>
    </div>
  ) : none ? (
    <div className={s.noChart}><Heading>No spatial layout</Heading><Note>{text((item.map as R).note) ?? null}</Note>{(item as R).absent ? <Note>Planned area · No built layout</Note> : null}</div>
  ) : <MapPiece ctx={ctx} item={asRec(item)} sv={sv} showMarks={showMarks} setShowMarks={setShowMarks} lit={lit} bossName={boss} />;
  return (
    <div className={s.layout}>
      <header className={s.title}>
        <div>
          <div className={s.eyeline}><StateFlag state={item.state ?? text(rec((item as R).development).state)} /> {text(item.meta.type)} {range}</div>
          <h1>{recordTitle(ctx.page)}</h1>
        </div>
        <div className={s.size}><small>{item.map.kind === 'grid' && hi.length ? 'Whole zone' : 'Size'}</small><b>{sizeText(asRec(item))}</b>{area ? <small className={s.area}>{area}</small> : null}</div>
      </header>
      <div className={s.survey}>
        <section className={s.surveyMain}>
          <div className={s.switchLine}>
            {!none ? <button type="button" className={d.action} aria-pressed={capture === null} onClick={() => setCapture(null)}><Icon name="grid" size={15} /> Map piece</button> : null}
            {med.length ? (
              <span className={s.thumbs}>
                {med.map((m, i) => (
                  <button key={m.path} type="button" className={s.thumb} aria-pressed={capture === i} title={`${basis(m)} · ${m.label}`} onClick={() => setCapture(i)}>
                    <Still ctx={ctx} m={m} /><span>{word(m, med)}</span>
                  </button>
                ))}
              </span>
            ) : null}
          </div>
          <div className={s.surveyMap}>{main}</div>
          <div className={s.surveyCensus} data-role="l2-map-census"><Census ctx={ctx} item={item} /></div>
        </section>
        <Side ctx={ctx} item={item} setLit={setLit} />
      </div>
    </div>
  );
}

export { zoneName };
