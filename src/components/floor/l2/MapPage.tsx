'use client';

/**
 * The zone and boss-arena page (owner round B2, prototype `atlas.js`): the place on its map (survey captures in the
 * whole city, a plan, or the world map) beside its notes, who and what is linked to it, its measures and its own
 * development. Counts nobody made stand in one line, not as empty tiles. A place with neither a map nor a picture says
 * what is known of it instead of showing an empty frame. An arena shows only itself.
 */
import { useMemo, useState } from 'react';
import type { FloorL2Item, JsonValue, MediaItem } from '@/lib/floor/types';
import { groundOf } from '@/lib/floor/read/l2/ground';
import { normalizeState } from '@/lib/floor/states';
import { Markdown } from '@/components/floor/md/Markdown';
import { Noted } from '@/components/ui/Noted';
import { Tooltip } from '@/components/ui/Tooltip';
import { Icon } from '../media/Icon';
import type { DeskContext } from './L2Page';
import { recordTitle } from './L2Page';
import { connections } from './connections';
import { LinksUnread } from './LinksUnread';
import { findEntry } from './directory';
import { Asset, Still } from './MediaView';
import MapPiece from './MapPiece';
import { sceneOf, shotsOf, worldScene } from './MapPieceScene';
import { measures, num, sizeText, type MeasureRow } from './mapGeometry';
import { basis, isConcept, pictures } from './media';
import { Fold, LinksRow, Note, Section, StatusLine, asRec, human, plain } from './parts';
import Production from './Production';
import { stepsOf, stepsStatus, type HeadStatus } from './recordStatus';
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

function word(m: MediaItem, all: MediaItem[]): string {
  if (isConcept(m)) return 'Concept';
  if (m.kind === 'map') return 'Game map';
  if (inPlay(m)) { const p = all.filter(inPlay); return p.length > 1 ? `In play ${p.indexOf(m) + 1}` : 'In play'; }
  return /icon/i.test(m.label) ? 'Icon' : 'Picture';
}

/** "Enemies", "NPCs", "Story events": the unit of a count when it says more than its key. */
const noun = (key: string, unit?: string) => { const u = unit && unit.toLowerCase() !== key.toLowerCase() ? unit : human(key); return u[0].toUpperCase() + u.slice(1); };

/** "Enemies" -> "Enemy", "Story beats" -> "Story beat". */
const one = (word: string) => (/ies$/.test(word) ? word.replace(/ies$/, 'y') : word.replace(/s$/, ''));

/** What is counted here, and in one line what nobody counts (a missing count is not zero). */
function Census({ ctx, item }: { ctx: DeskContext; item: Zone }) {
  const all = Object.entries(item.counts), other = describes(item);
  const known = all.filter(([, o]) => o.value), none = all.filter(([, o]) => o.value === 0), open = all.filter(([, o]) => o.value === undefined);
  return (
    <div className={s.surveyCensus} data-role="l2-map-census">
      {other && known.length ? <span className={s.quiet}>{`Planned for ${other.name}:`}</span> : null}
      {known.map(([k, o]) => <Noted key={k} note={o.note}><span className={s.counted}><b>{String(o.value)}</b><span>{o.value === 1 ? one(noun(k, o.unit)) : noun(k, o.unit)}</span></span></Noted>)}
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

/** Another zone this record's notes and figures describe: every figure drawn from them is said to be that zone's. */
const describes = (item: Zone) => { const o = rec((item as R).describes); return text(o.name) ? { key: String(o.key), name: String(o.name) } : null; };

const area = (m2: number) => (m2 >= 1e6 ? `${num(m2 / 1e6)} km\u00B2` : `${num(Math.round(m2))} m\u00B2`);
const captured = (item: Zone) => groundOf(shotsOf(item.survey).map((x) => x.boundsM));

/** Where the place stands: its production steps, or the state its record gives with the record's own reason. */
function standing(item: Zone): HeadStatus | null {
  const steps = stepsOf((item as R).steps);
  if (steps.length) return stepsStatus(steps);
  const why = text((item as R).stateWhy) ?? text(item.meta.lore);
  if (!item.state) return null;
  const open = normalizeState(item.state) === 'partial' || normalizeState(item.state) === 'missing';
  return { state: item.state, ...(open ? { why: why ?? (normalizeState(item.state) === 'partial' ? 'Started. What is still open is not recorded.' : undefined) } : {}) };
}

function headline(item: Zone): { label: string; value: string; more?: string } | null {
  const own = captured(item), other = describes(item);
  const part = item.map.kind === 'grid' && list((item.map as R).highlight).length > 0;
  if (own && (part || (own.captures > 1 && !own.box))) {
    return own.box ? { label: 'Surveyed ground', value: `${num(own.box[0])} \u00D7 ${num(own.box[1])} m`, more: area(own.m2) }
      : { label: 'Surveyed ground', value: `${own.captures} captures`, more: `${area(own.m2)} together` };
  }
  if (part) return { label: 'Its zone', value: sizeText(asRec(item)) };
  if (item.size.value === undefined) return null;
  const v = item.size.value;
  if (Array.isArray(v) && item.size.unit === 'm') return { label: 'Size', value: `${num(Number(v[0]))} \u00D7 ${num(Number(v[1]))} m`, more: area(Number(v[0]) * Number(v[1])) };
  return /diameter/.test(item.size.unit ?? '') ? { label: other ? `${other.name}\u2019s clearing` : 'Clearing', value: `${String(v)} m across` } : { label: 'Size', value: sizeText(asRec(item)) };
}

/** `point` lights a sector while it is pointed at; `pin` keeps it lit, for a finger or a key. */
function Side({ ctx, item, pinned, point, pin }: { ctx: DeskContext; item: Zone; pinned: number | null; point: (i: number | null) => void; pin: (i: number | null) => void }) {
  const [more, setMore] = useState(false);
  const meta = item.meta, map = item.map as R;
  const status = standing(item), other = describes(item);
  // A note the status line already says is not said twice.
  const lore = status?.why === text(meta.lore) ? undefined : text(meta.lore);
  const steps = stepsOf((item as R).steps);
  const links = connections(ctx.dir, asRec(item), ctx.page.key);
  const next = links.filter((l) => l.entry.kind === 'zone'), rest = links.filter((l) => l.entry.kind !== 'zone');
  const sectors = list(map.sectors).map(rec);
  const places = list(meta.places).map(rec).filter((p) => p.doc);
  const hi = list(map.highlight).map(String);
  const rows = measures(asRec(item));
  const sources = ([['Notes', text(meta.loreSource) ?? text(meta.source)], ['Note as written', text(meta.recordNote)], ['Size', item.size.source], ['Size note', item.size.note], ['Layout', text(map.source)], ['Origin', text(map.origin)], ['Layout note', text(map.note)],
    ...places.map((p) => ['Place as written', text(p.written)]), ...shotsOf(item.survey).map((v) => ['Survey capture', [v.file, v.scene, v.capturedAt, v.commit && `commit ${v.commit}`].filter(Boolean).join(' \u00B7 ')])] as [string, string | undefined][]).filter((x) => x[1]);
  return (
    <section className={s.side} aria-label="About this place">
      {lore || !status?.why || text((item as R).inconsistency) || text(meta.look) ? <section className={[s.about, more ? s.open : ''].join(' ')}>
          {text((item as R).inconsistency) ? <p className={d.warning}>{text((item as R).inconsistency)}{other ? <> <button type="button" className={d.textBtn} onClick={() => ctx.open('zone', other.key)}>{`Open ${other.name}`}</button></> : null}</p> : null}
          {lore && lore.length > 300 ? <><div className={s.clamp}><Markdown text={lore} dataRole="l2-map-notes" /></div><button type="button" className={[d.textBtn, s.more].join(' ')} onClick={() => setMore(!more)}>{more ? 'Show less' : 'Read all'}</button></> : lore ? <Markdown text={lore} dataRole="l2-map-notes" /> : status?.why ? null : <p data-role="l2-map-notes" className={s.quiet}>No notes are written for this place.</p>}
          {text(meta.look) ? <Note>{text(meta.look)}</Note> : null}
      </section> : null}
      {rest.length ? <Section title="Connected"><LinksRow links={rest} onOpen={ctx.open} /></Section> : null}
      <LinksUnread dir={ctx.dir} />
      {next.length ? <Section title="Next to it" count={next.length}><LinksRow links={next} onOpen={ctx.open} /></Section> : null}
      {sectors.length ? (
        <Section title={other ? `Sectors of ${other.name}` : 'Sectors'} count={sectors.length}>
          <div className={s.places}>
            {sectors.map((a, i) => (
              <button key={i} type="button" className={s.place} aria-pressed={pinned === i} onClick={() => pin(pinned === i ? null : i)} onPointerEnter={() => point(i)} onPointerLeave={() => point(null)} onFocus={() => point(i)} onBlur={() => point(null)}>
                <b>{text(a.label) ?? text(a.id)}</b>
                <Markdown text={text(a.terrain)} compact />
                {text(a.role) ? <small>{text(a.role)}</small> : null}
              </button>
            ))}
          </div>
        </Section>
      ) : null}
      {places.length ? <Section title="Places in this zone" count={places.length}><div className={s.places}>{places.map((p, i) => <div key={i} className={s.place}><b>{text(p.name) ?? human(text(p.id) ?? '')}</b><Markdown text={text(p.doc)} compact /></div>)}</div></Section> : null}
      <Production steps={steps} />
      <Section title="Size &amp; measures">
        {map.kind === 'grid' ? (
          <>
            {hi.length ? <Rows rows={shotsOf(item.survey).map((v, i, l) => ({ label: l.length > 1 ? `Capture ${i + 1}` : 'Surveyed', value: `${num(v.widthM)} \u00D7 ${num(v.heightM)} m`, ...(i === l.length - 1 ? { mean: `${l.length === 1 ? 'One capture' : 'Separate captures'} of this place, in metres.` } : {}) }))} /> : null}
            {[...new Set(rows.map((r) => r.zone))].map((z, i) => <Fold key={z ?? i} title={hi.length ? `The whole ${z} zone` : `${z} zone`} open={!hi.length && !i}><Rows rows={rows.filter((r) => r.zone === z)} /></Fold>)}
          </>
        ) : rows.length ? <Rows rows={rows} />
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
        <p>{text((item as R).stateWhy) ? 'The picture that showed this place is gone from the game folder, and Poof has no other.' : item.state === 'done' ? 'The game\u2019s record marks this place done, but holds no survey capture, plan or picture that shows it.' : 'Nothing shows this place yet.'}</p>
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
  const [pointed, setPointed] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  // The sectors are on the page's own map: a pressed one is looked at there, not under a picture.
  const pin = (i: number | null) => { setPinned(i); setPointed(null); if (i !== null && own) setShow('map'); };
  const cur = typeof show === 'number' ? med[show] : null;
  const size = headline(item), status = standing(item);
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
          <div className={s.eyeline}>{[type && item.meta.group ? human(type) : '', range].filter(Boolean).join(' \u00B7 ')}</div>
          <h1>{recordTitle(ctx.page)}</h1>
          {status ? <StatusLine x={status} /> : null}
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
                    <Tooltip key={m.path} content={basis(m)}>
                    <button type="button" className={s.thumb} aria-pressed={show === i} onClick={() => setShow(i)}>
                      <Still ctx={ctx} m={m} /><span>{word(m, med)}</span>
                    </button>
                    </Tooltip>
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
              ) : scene ? <MapPiece key={`${ctx.page.key}${scene.kind}`} ctx={ctx} item={asRec(item)} scene={scene} sv={shotsOf(item.survey)[0] ?? null} lit={pointed ?? pinned} bossName={boss} /> : <Blank item={item} />}
            </div>
            <Census ctx={ctx} item={item} />
          </section>
          <Side ctx={ctx} item={item} pinned={pinned} point={setPointed} pin={pin} />
        </div>
    </div>
  );
}
