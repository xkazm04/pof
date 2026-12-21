'use client';

/**
 * Graphics (prototype `surface.js` `wall`, `detail.js` `groups`, `styleInfo`, `pairs`, `wipe`): the current set
 * beside the art direction; explored directions, variants and studies as concepts with their verdicts; pin A, pick
 * B to compare side by side, and on same-frame studies (same shape, stills) wipe or onion-skin one over the other.
 */
import { useState } from 'react';
import type { FloorL2Item, JsonValue, MediaItem } from '@/lib/floor/types';
import { MediaItemSchema } from '@/lib/floor/types';
import { Icon } from '../media/Icon';
import type { DeskContext } from './L2Page';
import { Asset, Player, Still } from './MediaView';
import { basis, cap, isGif } from './media';
import { Fields, Fold, Heading, Note, plain } from './parts';
import s from './GraphicsWall.module.css';
import d from './L2Page.module.css';

type Graphics = Extract<FloorL2Item, { kind: 'graphics' }>;
type R = Record<string, JsonValue>;
interface Shot { m: MediaItem; title: string; category?: string; verdict?: string; score?: string; ladder?: string; source?: string; i: number }
interface Group { name: string; note?: string; items: Shot[] }

const rec = (v: JsonValue | undefined): R => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const list = (v: JsonValue | undefined): R[] => (Array.isArray(v) ? v.map(rec) : []);
const t = (v: JsonValue | undefined): string | undefined => (typeof v === 'string' && v ? v : typeof v === 'number' ? String(v) : undefined);
/** A wall entry's media item: the item's own media fields (the wall adds a `category` beside them). */
const media = (v: R): MediaItem | null => {
  const { category: _category, ...rest } = v;
  void _category;
  const p = MediaItemSchema.safeParse(rest);
  return p.success ? p.data : null;
};

function groups(item: Graphics): Group[] {
  const c = rec(item.current), a = rec(item.alternatives), b = rec(item.settings);
  const shots = (xs: (Omit<Shot, 'm'> & { m: MediaItem | null })[]): Shot[] => xs.flatMap((x) => (x.m ? [{ ...x, m: x.m }] : []));
  const out: Group[] = [{ name: 'Current', note: t(c.note) ?? t(c.source), items: shots(list(c.items).map((x, i) => ({ m: media(x), title: t(x.label) ?? '', category: t(x.category), i }))) }];
  const set = (name: string, entries: R[], note?: string) => {
    const items = shots(entries.flatMap((x) => (Array.isArray(x.media) ? list(x.media) : [x]).map((m, i) => ({ m: media(m), title: t(x.name) ?? t(x.id) ?? t(m.label) ?? '', category: t(x.id), verdict: t(x.verdict), score: t(x.score), ladder: t(x.ladder), source: t(x.source), i }))));
    if (items.length) out.push({ name, note, items });
  };
  set('Print shaders', list(rec(b.engineComparison).items), t(rec(b.engineComparison).note));
  set('Directions', list(a.directionsV2), t(a.note));
  set('Variants', list(a.variants), t(a.note));
  set('Animation studies', list(a.items), t(a.note));
  set('Devices', list(b.items), t(b.note));
  return out;
}

function StyleInfo({ item }: { item: Graphics }) {
  const a = rec(item.artStyle), b = rec(item.alternatives), c = rec(item.settings);
  return (
    <>
      <Heading>Art style</Heading>
      <Note>{t(a.statement) ?? null}</Note>
      <Fields value={a} skip={['statement', 'locks', 'sources', 'source', 'locksSource']} />
      {a.locks !== undefined ? <Fold title="Owner locks"><Fields value={a.locks} /></Fold> : null}
      <Heading>Graphics settings</Heading>
      <Note>{t(c.playerSettingsNote) ?? t(c.note) ?? null}</Note>
      {c.playerSettings !== undefined ? <Fold title="Player display options"><Fields value={c.playerSettings} /></Fold> : null}
      {c.lookProfiles !== undefined ? <Fold title="Developer look profiles"><Fields value={c.lookProfiles} /></Fold> : null}
      <Heading>Alternatives</Heading>
      <Note>{t(b.note) ?? null}</Note>
      {b.targetRound !== undefined ? <Fold title={`Target round · ${list(rec(b.targetRound).items).length} decisions`}><Fields value={b.targetRound} /></Fold> : null}
      <Fold title="Style sources"><Fields value={a.sources ?? a.source ?? 'Not recorded'} /></Fold>
    </>
  );
}

function Compare({ ctx, a, b }: { ctx: DeskContext; a: MediaItem; b: MediaItem }) {
  const same = !!(a.w && a.h && b.w && b.h) && a.w * b.h === b.w * a.h && !isGif(a) && !isGif(b);
  const [mode, setMode] = useState<'pair' | 'wipe' | 'onion'>('pair');
  const [split, setSplit] = useState(50);
  return (
    <div className={s.dual}>
      {mode === 'pair' ? (
        <div className={s.paired}>
          {[a, b].map((m, i) => <div key={m.path}><div className={s.pairName}>{i ? 'B' : 'A'} · {plain(m.label)}</div><Player ctx={ctx} m={m} /></div>)}
        </div>
      ) : (
        <div className={s.slider}>
          <div className={s.wipeNotes}><b>A · {plain(a.label)}</b><b>B · {plain(b.label)}</b></div>
          <div className={s.wipe}>
            <div className={mode === 'onion' ? s.onion : undefined} style={{ aspectRatio: `${a.w} / ${a.h}`, ['--split' as string]: `${split}%`, ['--mix' as string]: String(split / 100) }}>
              <Still ctx={ctx} m={b} /><Still ctx={ctx} m={a} />
              {mode === 'wipe' ? <i /> : null}
              <input type="range" min={0} max={100} value={split} aria-label={mode === 'wipe' ? 'Wipe between frames' : 'Blend between frames'} onChange={(e) => setSplit(Number(e.currentTarget.value))} />
            </div>
          </div>
        </div>
      )}
      {same ? (
        <div className={d.btnLine}>
          {(['pair', 'wipe', 'onion'] as const).map((k) => <button key={k} type="button" className={d.action} aria-pressed={mode === k} onClick={() => setMode(k)}>{k === 'pair' ? 'Side by side' : k === 'wipe' ? 'Wipe between frames' : 'Onion skin'}</button>)}
        </div>
      ) : null}
    </div>
  );
}

export default function GraphicsWall({ ctx, item }: { ctx: DeskContext; item: Graphics }) {
  const sets = groups(item);
  const [idx, setIdx] = useState(0);
  const [cat, setCat] = useState('');
  const [pin, setPin] = useState<MediaItem | null>(null);
  const z = sets[idx] ?? sets[0];
  const categories = [...new Set(z.items.map((x) => x.category).filter((x): x is string => !!x))];
  const choose = (m: MediaItem) => {
    if (pin && pin.path !== m.path) { ctx.dialog(`Compare · ${basis(pin)} / ${basis(m)}`, <Compare ctx={ctx} a={pin} b={m} />, 'loupe'); return; }
    setPin(pin?.path === m.path ? null : m);
  };
  return (
    <div className={s.layout}>
      <header className={s.title}>
        <h1>Graphics</h1>
        <nav className={s.tabs}>
          {sets.map((x, i) => <button key={x.name} type="button" aria-pressed={i === idx} onClick={() => { setIdx(i); setCat(''); }}>{x.name} <span>{x.items.length}</span></button>)}
          <button type="button" onClick={() => ctx.dialog('Style & settings', <StyleInfo item={item} />)}>Style &amp; settings</button>
        </nav>
      </header>
      <div className={s.cols}>
        <section className={s.main}>
          <div className={s.batch}>
            {idx === 0 ? (
              <div className={d.btnLine}>{['', ...categories].map((c) => <button key={c || 'all'} type="button" className={d.action} aria-pressed={cat === c} onClick={() => setCat(c)}>{c ? cap(c) : 'All'}</button>)}</div>
            ) : <small>{plain(z.note ?? '')}</small>}
          </div>
          <div className={[s.grid, idx === 0 ? s.current : ''].join(' ')}>
            {z.items.filter((x) => !cat || x.category === cat).map((x) => {
              const held = pin?.path === x.m.path;
              return (
                <article key={`${x.m.path}|${x.i}`} className={[s.print, held ? s.held : ''].join(' ')}>
                  {isGif(x.m) ? <Player ctx={ctx} m={x.m} /> : <Asset ctx={ctx} m={x.m} credit={false} />}
                  <div className={s.caption}>
                    <span><small>{idx === 0 && x.category ? `${cap(x.category)} · ` : ''}{basis(x.m)}</small><b>{plain(idx === 0 ? x.m.label : x.title + (x.i ? ` · ${x.i + 1}` : ''))}</b></span>
                    <button type="button" className={d.action} aria-pressed={held} title="Select two images to compare" onClick={() => choose(x.m)}>{held ? 'Clear A' : pin ? 'Compare' : 'A / B'}</button>
                  </div>
                  {x.verdict ? <Fold title={`Verdict${x.score !== undefined ? ` · Score ${x.score}` : ''}`}><Note>{x.verdict}</Note><Note>{x.ladder ?? null}</Note><Note>{x.source ?? null}</Note></Fold> : null}
                </article>
              );
            })}
          </div>
        </section>
        <aside className={s.brief}>
          {pin ? <div className={s.pinned}><b>A · {plain(pin.label)}</b><Note>Pick another frame to compare.</Note><button type="button" className={d.action} onClick={() => setPin(null)}>Clear A</button></div> : null}
          <div className={s.empty}><Icon name="info" /> No settings comparison captured</div>
          <Note>{t(rec(item.current).note) ?? null}</Note>
          <StyleInfo item={item} />
        </aside>
      </div>
    </div>
  );
}
