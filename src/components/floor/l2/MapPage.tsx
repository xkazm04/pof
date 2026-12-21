'use client';

/**
 * The zone and boss-arena page (owner round B2, prototype `atlas.js`): the place on its map (survey captures in the
 * whole city, a plan, or the world map) beside its notes, who and what is linked to it, its measures and its own
 * development. Counts nobody made stand in one line, not as empty tiles. A place with neither a map nor a picture says
 * what is known of it instead of showing an empty frame. An arena shows only itself.
 */
import { useMemo, useState } from 'react';
import type { FloorL2Item, JsonValue, MediaItem } from '@/lib/floor/types';
import { Markdown } from '@/components/floor/md/Markdown';
import { Icon } from '../media/Icon';
import type { DeskContext } from './L2Page';
import { recordTitle } from './L2Page';
import { connections } from './connections';
import { findEntry } from './directory';
import { Asset, Still } from './MediaView';
import MapPiece from './MapPiece';
import { sceneOf, shotsOf, worldScene } from './MapPieceScene';
import { measures, num, sizeText, type MeasureRow } from './mapGeometry';
import { basis, isConcept, pictures } from './media';
import { Fold, LinksRow, Note, Section, StateFlag, asRec, human, plain } from './parts';
import s from './MapPage.module.css';
import d from './L2Page.module.css';

type Zone = Extract<FloorL2Item, { kind: 'zone' }>;
type R = Record<string, JsonValue>;
const rec = (v: JsonValue | undefined): R => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const list = (v: JsonValue | undefined): JsonValue[] => (Array.isArray(v) ? v : []);
const text = (v: JsonValue | undefined): string | undefined => (typeof v === 'string' && v ? v : typeof v === 'number' ? String(v) : undefined);

/** A picture of the place in play (filmed in the running game): a slice of play, not the place. */
const inPlay = (m: MediaItem) => m.kind === 'ingame';
/** What a caption adds to "a frame from the running game": nothing when the label only repeats it. */
const caption = (m: MediaItem) => {
  const said = plain(m.label).replace(/^[a-z\d]+(?:_[a-z\d]+)+ \(([^)]*)\)$/, (_, about: string) => about.replace(/,? concept only/, '')).replace(/ ?\((?:the|docs)[^)]*\)/, '');
  return /^In-game (picture|capture)$/.test(said) ? '' : said ? `${said[0].toUpperCase()}${said.slice(1)}.` : '';
};
/** A place's description without the work-order code some of them open with ("w07 VC-13: "). */
const placeWords = (doc: string | undefined) => { const t = (doc ?? '').replace(/^w\d+ [A-Z]+-\d+: ?/, ''); return t ? t[0].toUpperCase() + t.slice(1) : undefined; };

function word(m: MediaItem, all: MediaItem[]): string {
  if (isConcept(m)) return 'Concept';
  if (m.kind === 'map') return 'Game map';
  if (inPlay(m)) { const p = all.filter(inPlay); return p.length > 1 ? `In play ${p.indexOf(m) + 1}` : 'In play'; }
  return /icon/i.test(m.label) ? 'Icon' : 'Picture';
}

/** "Enemies", "NPCs", "Story events": the unit of a count when it says more than its key. */
const noun = (key: string, unit?: string) => { const u = unit && unit.toLowerCase() !== key.toLowerCase() ? unit : human(key); return u[0].toUpperCase() + u.slice(1); };

/** What is counted here, and in one line what nobody counts (a missing count is not zero). */
function Census({ ctx, item }: { ctx: DeskContext; item: Zone }) {
  const all = Object.entries(item.counts);
  const known = all.filter(([, o]) => o.value), none = all.filter(([, o]) => o.value === 0), open = all.filter(([, o]) => o.value === undefined);
  return (
    <div className={s.surveyCensus} data-role="l2-map-census">
      {known.map(([k, o]) => <span key={k} className={s.counted} title={o.note}><b>{String(o.value)}</b><span>{o.value === 1 ? noun(k, o.unit).replace(/s$/, '') : noun(k, o.unit)}</span></span>)}
      {none.length ? <span className={s.quiet}>{`None recorded: ${none.map(([k, o]) => noun(k, o.unit)).join(', ')}`}</span> : null}
      {open.length ? (
        <button type="button" onClick={() => ctx.dialog(`Not counted in ${recordTitle(ctx.page)}`, <>{open.map(([k, o]) => <Section key={k} title={human(k)}><Note>{o.note ?? 'No source counts them.'}</Note></Section>)}</>)}>
          {`Not counted: ${open.map(([k]) => human(k)).join(', ')}`}
        </button>
      ) : null}
    </div>
  );
}

function Rows({ rows }: { rows: readonly MeasureRow[] }) {
  return (
    <dl className={s.mrows}>
      {rows.map((r, i) => (
        <div key={`${r.label}${i}`}>
          <dt>{r.label}</dt>
          <dd>
            {r.bars ? <span className={s.bars}>{r.bars.map((b) => <span key={b.k}><em>{human(b.k)}</em><i style={{ ['--v' as string]: b.v }} /><b>{b.text}</b></span>)}</span> : r.value}
            {r.mean ? <small>{r.mean}</small> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The measured extent of the place itself: its survey captures together, in metres. */
function captured(item: Zone): [number, number] | null {
  const b = shotsOf(item.survey).map((x) => x.boundsM);
  return b.length ? [Math.max(...b.map((x) => x[2])) - Math.min(...b.map((x) => x[0])), Math.max(...b.map((x) => x[3])) - Math.min(...b.map((x) => x[1]))] : null;
}

function headline(item: Zone): { label: string; value: string; more?: string } | null {
  const own = captured(item);
  const part = item.map.kind === 'grid' && list((item.map as R).highlight).length > 0;
  const area = (w: number, h: number) => (w * h >= 1e6 ? `${num((w * h) / 1e6)} km\u00B2` : `${num(Math.round(w * h))} m\u00B2`);
  if (part && own) return { label: 'Surveyed ground', value: `${num(own[0])} \u00D7 ${num(own[1])} m`, more: area(...own) };
  if (part) return { label: 'Its zone', value: sizeText(asRec(item)) };
  if (item.size.value === undefined) return null;
  const v = item.size.value;
  if (Array.isArray(v) && item.size.unit === 'm') return { label: 'Size', value: `${num(Number(v[0]))} \u00D7 ${num(Number(v[1]))} m`, more: area(Number(v[0]), Number(v[1])) };
  return /diameter/.test(item.size.unit ?? '') ? { label: 'Clearing', value: `${String(v)} m across` } : { label: 'Size', value: sizeText(asRec(item)) };
}

function Side({ ctx, item, setLit }: { ctx: DeskContext; item: Zone; setLit: (i: number | null) => void }) {
  const [more, setMore] = useState(false);
  const meta = item.meta, map = item.map as R, dev = rec((item as R).development);
  const lore = text(meta.lore);
  const links = connections(ctx.dir, asRec(item), ctx.page.key);
  const next = links.filter((l) => l.entry.kind === 'zone'), rest = links.filter((l) => l.entry.kind !== 'zone');
  const sectors = list(map.sectors).map(rec);
  const places = list(meta.places).map(rec).filter((p) => p.doc);
  const parts = list((item as R).parts ?? dev.parts).map(rec);
  const hi = list(map.highlight).map(String);
  const m = measures(asRec(item));
  const done = parts.filter((p) => p.state === 'done').length;
  const sources = ([['Notes', text(meta.loreSource) ?? text(meta.source)], ['Note as written', text(meta.recordNote)], ['Size', item.size.source], ['Size note', item.size.note], ['Layout', text(map.source)], ['Origin', text(map.origin)], ['Layout note', text(map.note)], ['Development', text(dev.source) ?? text((item as R).partsSource)],
    ...shotsOf(item.survey).map((v) => ['Survey capture', [v.file, v.scene, v.capturedAt, v.commit && `commit ${v.commit}`].filter(Boolean).join(' \u00B7 ')])] as [string, string | undefined][]).filter((x) => x[1]);
  return (
    <section className={s.side} aria-label="About this place">
      <section className={[s.about, more ? s.open : ''].join(' ')}>
          {text((item as R).inconsistency) ? <p className={d.warning}>{text((item as R).inconsistency)}</p> : null}
          {lore && lore.length > 300 ? <><div className={s.clamp}><Markdown text={lore} dataRole="l2-map-notes" /></div><button type="button" className={[d.textBtn, s.more].join(' ')} onClick={() => setMore(!more)}>{more ? 'Show less' : 'Read all'}</button></> : lore ? <Markdown text={lore} dataRole="l2-map-notes" /> : <p data-role="l2-map-notes" className={s.quiet}>No notes are written for this place.</p>}
          {text(meta.look) ? <Note>{text(meta.look)}</Note> : null}
      </section>
      {rest.length ? <Section title="Linked to it"><LinksRow links={rest} onOpen={ctx.open} /></Section> : null}
      {next.length ? <Section title="Next to it" count={next.length}><LinksRow links={next} onOpen={ctx.open} /></Section> : null}
      {sectors.length ? (
        <Section title="Sectors" count={sectors.length}>
          <div className={s.places}>
            {sectors.map((a, i) => (
              <button key={i} type="button" className={s.place} onPointerEnter={() => setLit(i)} onPointerLeave={() => setLit(null)} onFocus={() => setLit(i)} onBlur={() => setLit(null)}>
                <b>{text(a.label) ?? text(a.id)}</b>
                <Markdown text={text(a.terrain)} compact />
                {text(a.role) ? <small>{text(a.role)}</small> : null}
              </button>
            ))}
          </div>
        </Section>
      ) : null}
      {places.length ? <Section title="Places in this zone" count={places.length}><div className={s.places}>{places.map((p, i) => <div key={i} className={s.place}><b>{human(text(p.id) ?? '')}</b><Markdown text={placeWords(text(p.doc))} compact /></div>)}</div></Section> : null}
      {parts.length ? (
        <Section title={(item as R).partsNote ? 'Production steps' : 'Story beats'} count={`${done} of ${parts.length} done`}>
          <div className={s.devList}>
            {parts.map((p, i) => {
              const id = text(p.id) ?? '';
              const beat = findEntry(ctx.dir, 'beat', id);
              const inner = <><span>{text(p.label) ?? id}{text(p.note) ? <small>{plain(String(p.note))}</small> : null}</span><StateFlag state={text(p.state)} /></>;
              return beat ? <button key={i} type="button" onClick={() => ctx.open('beat', beat.key)}>{inner}</button> : <div key={i}>{inner}</div>;
            })}
          </div>
        </Section>
      ) : text(dev.note) ? <Section title="Development"><Markdown text={text(dev.note)} compact /></Section> : null}
      <Section title="Size &amp; measures">
        {map.kind === 'grid' ? (
          <>
            {hi.length && captured(item) ? <Rows rows={[{ label: 'Surveyed', value: headline(item)?.value ?? '', mean: `${shotsOf(item.survey).length === 1 ? 'One capture' : `${shotsOf(item.survey).length} captures`} of this place, in metres.` }]} /> : null}
            {[...new Set(m.rows.map((r) => r.zone))].map((z, i) => <Fold key={z ?? i} title={hi.length ? `The whole ${z} zone` : `${z} zone`} open={!hi.length && !i}><Rows rows={m.rows.filter((r) => r.zone === z)} /></Fold>)}
          </>
        ) : m.rows.length ? <Rows rows={m.rows} />
          : <p className={s.quiet}>{captured(item) ? 'Measured from its survey capture, in metres.' : 'No source measures it.'}</p>}
      </Section>
      {sources.length ? <Fold title="Sources"><dl className={[s.mrows, s.src].join(' ')}>{sources.map(([k, v], i) => <div key={i}><dt>{k}</dt><dd>{plain(String(v))}</dd></div>)}</dl></Fold> : null}
    </section>
  );
}

/** Neither a map nor a picture exists: unsurveyed ground, and on it what is known. */
function Blank({ item }: { item: Zone }) {
  return (
    <div className={s.blank} data-role="l2-map-blank">
      <div>
        <h2>Not mapped or filmed yet</h2>
        <p>{item.state === 'done' ? 'The game\u2019s record marks this place done, but holds no survey capture, plan or picture that shows it.' : 'Nothing shows this place yet.'}</p>
        <p className={s.quiet}>A survey capture from above, a plan, or a picture from the running game appears here as soon as one is handed in.</p>
      </div>
    </div>
  );
}

export default function MapPage({ ctx, item }: { ctx: DeskContext; item: Zone }) {
  const med = pictures(item);
  const map = item.map as R;
  const own = useMemo(() => sceneOf(asRec(item), item.survey), [item]);
  const world = useMemo(() => (map.kind === 'sectors' && map.world ? worldScene(rec(map.world), [item.l1.id]) : null), [map, item.l1.id]);
  const [show, setShow] = useState<number | 'map' | 'world'>(own ? 'map' : 0);
  const [lit, setLit] = useState<number | null>(null);
  const cur = typeof show === 'number' ? med[show] : null;
  const size = headline(item);
  const act = text(item.meta.act) ? findEntry(ctx.dir, 'questmap', `act:${String(item.meta.act)}`)?.name ?? human(String(item.meta.act)) : undefined;
  const range = text(item.meta.levelRange) ? `Level ${text(item.meta.levelRange)}` : act;
  const boss = text(item.meta.boss) ? findEntry(ctx.dir, 'character', String(item.meta.boss))?.name ?? human(String(item.meta.boss)) : undefined;
  const scene = show === 'world' ? world : own;
  const type = text(item.meta.type);
  const tabs = (own ? 1 : 0) + (world ? 1 : 0) + med.length;
  return (
    <div className={s.layout}>
      <header className={s.title}>
        <div>
          <div className={s.eyeline}><StateFlag state={item.state ?? text(rec((item as R).development).state)} /> {[type && item.meta.group ? human(type) : '', range].filter(Boolean).join(' \u00B7 ')}</div>
          <h1>{recordTitle(ctx.page)}</h1>
        </div>
        {size ? <div className={s.size}><small>{size.label}</small><b>{size.value}</b>{size.more ? <small className={s.area}>{size.more}</small> : null}</div> : null}
      </header>
      <div className={s.survey}>
          <section className={s.surveyMain}>
            <div className={s.switchLine} hidden={tabs < 2}>
              {own ? <button type="button" className={d.action} aria-pressed={show === 'map'} onClick={() => setShow('map')}><Icon name="grid" size={15} /> {own.kind === 'world' ? 'World map' : 'Map'}</button> : null}
              {world ? <button type="button" className={d.action} aria-pressed={show === 'world'} onClick={() => setShow('world')}><Icon name="layers" size={15} /> World map</button> : null}
              {med.length ? (
                <span className={s.thumbs}>
                  {med.map((m, i) => (
                    <button key={m.path} type="button" className={s.thumb} aria-pressed={show === i} title={basis(m)} onClick={() => setShow(i)}>
                      <Still ctx={ctx} m={m} /><span>{word(m, med)}</span>
                    </button>
                  ))}
                </span>
              ) : null}
            </div>
            <div className={s.surveyMap}>
              {cur ? (
                <div className={s.pinUp}>
                  <Asset ctx={ctx} m={cur} credit={false} />
                  <div className={s.pinCap}><b>{isConcept(cur) ? 'Concept art, not the game.' : cur.kind === 'map' ? 'Zone map from the game.' : inPlay(cur) ? 'A frame from the running game.' : `${basis(cur)}.`}</b> {caption(cur)}</div>
                </div>
              ) : scene ? <MapPiece key={`${ctx.page.key}${scene.kind}`} ctx={ctx} item={asRec(item)} scene={scene} sv={shotsOf(item.survey)[0] ?? null} lit={lit} bossName={boss} /> : <Blank item={item} />}
            </div>
            <Census ctx={ctx} item={item} />
          </section>
          <Side ctx={ctx} item={item} setLit={setLit} />
        </div>
    </div>
  );
}
