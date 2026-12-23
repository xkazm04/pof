'use client';

/**
 * The bench of the asset page: the tools (ground, zoom, one picture / flip through / line-up), the stage, and the
 * files that belong with the picture. Any file of a set can be put on the stage; the record's own picture stays one
 * click away at the start of the strip.
 */
import { useEffect, useState } from 'react';
import type { AssetItem, Picture, PictureSet } from '@/lib/floor/model/l2/asset';
import { Tooltip } from '@/components/ui/Tooltip';
import { useFloorKeys } from '../../keys';
import ClipPlayer from '../../media/ClipPlayer';
import type { DeskContext } from '../L2Page';
import { Empty, Stage, cropStyle, type Ground, type Zoom } from './Stage';
import { LineUp } from './LineUp';
import { absence, percent, stepZoom } from './words';
import s from './Asset.module.css';

type Mode = 'one' | 'flip' | 'lineup';
const GROUNDS: readonly { id: Ground; label: string }[] = [{ id: 'checker', label: 'Checker' }, { id: 'paper', label: 'Paper' }, { id: 'dark', label: 'Dark' }];
/** The files carry no timing: the flip rate is Poof's, and the player says so. */
const FLIP_MS = 140;
/** Poses are held longer than effect frames. */
const PLAY_MS = 260;

function Thumb({ p, src, on, ground, label, onPick }: { p: Picture; src: string; on: boolean; ground: Ground; label?: string; onPick: () => void }) {
  // A thumbnail of a game file, served small.
  // eslint-disable-next-line @next/next/no-img-element
  const img = <img src={src} alt="" loading="lazy" draggable={false} style={cropStyle(p.cell)} />;
  return (
    <Tooltip content={label ?? p.name}>
    <button type="button" className={s.thumb} data-ground={ground} aria-pressed={on} aria-label={label ?? p.name} onClick={onPick}>
      {p.cell && p.w && p.h ? <span className={s.crop} style={{ aspectRatio: `${p.w} / ${p.h}` }}>{img}</span> : img}
    </button>
    </Tooltip>
  );
}

export function Bench({ ctx, item, ground, onGround }: { ctx: DeskContext; item: AssetItem; ground: Ground; onGround: (g: Ground) => void }) {
  const own = item.picture;
  const sets = item.sets ?? [];
  const [zoom, setZoom] = useState<Zoom>('fit');
  const [mode, setMode] = useState<Mode>('one');
  // The folder is a second look, not part of the record: it stays closed, so the picture gets the room.
  const [setKey, setSetKey] = useState<PictureSet['key'] | undefined>(sets[0]?.key === 'folder' ? undefined : sets[0]?.key);
  const [playing, setPlaying] = useState(false);
  const [picked, setPicked] = useState<Picture | null>(null);
  const [scale, setScale] = useState(1);
  const shown = picked ?? own ?? sets[0]?.pictures[0];
  const set = sets.find((x) => x.key === setKey);
  const numbered = sets.find((x) => x.key === 'numbered');
  const canLine = item.siblings.filter((x) => x.picture?.w).length > 1;
  // The line-up stands on measured pictures; whoever is not in it is counted, so it never passes for the whole collection.
  const bare = item.siblings.filter((x) => !x.picture).length, unsized = item.siblings.filter((x) => x.picture && !(x.picture.w && x.picture.h)).length;
  const absent = [bare ? `${bare} more ${bare === 1 ? 'has' : 'have'} no picture` : '', unsized ? `${unsized} of unknown size ${unsized === 1 ? 'is' : 'are'} left out` : ''].filter(Boolean).join(', ');
  const drawings = sets.find((x) => x.key === 'frames')?.pictures;
  const pick = (p: Picture | null) => { setPlaying(false); setPicked(p); setMode('one'); if (!p?.cell !== !picked?.cell) setZoom('fit'); };
  const change = (m: Mode) => { setPlaying(false); setMode(m); setZoom('fit'); };
  useEffect(() => {
    if (!playing || !drawings) return;
    const t = setInterval(() => setPicked((p) => drawings[((p?.cell?.index ?? -1) + 1) % drawings.length]), PLAY_MS);
    return () => clearInterval(t);
  }, [playing, drawings]);

  // The keys of the maps and diagrams; a flip through has no zoom, so it offers none.
  useFloorKeys({ scopes: ['map', 'room', 'item'], surfaces: { item: 'picture' } }, shown && mode !== 'flip' ? {
    'picture.zoomIn': () => setZoom(stepZoom(scale, 1)), 'picture.zoomOut': () => setZoom(stepZoom(scale, -1)), 'picture.fit': () => setZoom('fit'),
  } : {});

  if (!shown) {
    const others = item.siblings.filter((x) => x.picture?.w).length;
    return (
      <div className={s.bench} data-empty="" data-alone={others ? undefined : ''} data-role="asset-bench">
        <Empty title={absence(item).title}>{absence(item).text}</Empty>
        {others ? (
          <div className={s.others}>
            <p>What the collection already has, side by side at one scale</p>
            <LineUp siblings={item.siblings} current={ctx.page.key} ground="paper" zoom="fit" onScale={setScale} media={ctx.media} onOpen={(k) => ctx.open('asset', k)} />
          </div>
        ) : null}
      </div>
    );
  }
  return (
    <div className={s.bench} data-role="asset-bench">
      <div className={s.tools}>
        <div className={s.group} role="group" aria-label="Ground behind the picture">
          {GROUNDS.map((g) => (
            <button key={g.id} type="button" aria-pressed={ground === g.id} onClick={() => onGround(g.id)}><i className={s.swatch} data-ground={g.id} aria-hidden="true" />{g.label}</button>
          ))}
        </div>
        {mode === 'flip' ? null : (
          <div className={s.group} role="group" aria-label="Zoom">
            <button type="button" aria-label="Zoom out" onClick={() => setZoom(stepZoom(scale, -1))}>{'\u2212'}</button>
            <output aria-live="off">{percent(scale)}</output>
            <button type="button" aria-label="Zoom in" onClick={() => setZoom(stepZoom(scale, 1))}>+</button>
            <button type="button" aria-pressed={zoom === 'fit'} onClick={() => setZoom('fit')}>Fit</button>
            <Tooltip content="One picture pixel per screen pixel"><button type="button" aria-pressed={zoom === 1} onClick={() => setZoom(1)}>True pixels</button></Tooltip>
          </div>
        )}
        {numbered || canLine ? (
          <div className={s.group} role="group" aria-label="View">
            <button type="button" aria-pressed={mode === 'one'} onClick={() => change('one')}>One picture</button>
            {numbered ? <button type="button" aria-pressed={mode === 'flip'} onClick={() => change('flip')}>Flip through {numbered.pictures.length}</button> : null}
            {canLine ? <button type="button" aria-pressed={mode === 'lineup'} onClick={() => change('lineup')}>Line-up</button> : null}
          </div>
        ) : null}
        {drawings && mode === 'one' ? (
          <div className={s.group}><button type="button" aria-pressed={playing} onClick={() => { if (!playing) { setZoom('fit'); if (!picked?.cell) setPicked(drawings[0]); } setPlaying(!playing); }}>{playing ? 'Stop' : `Play the ${drawings.length} drawings`}</button></div>
        ) : null}
        {mode === 'flip' || playing ? <div className={s.caption}>Poof{'\u2019'}s speed, not the game{'\u2019'}s</div> : null}
        {mode === 'lineup' && absent ? <div className={s.caption}>{absent}</div> : null}
        {mode === 'one' && picked && !playing ? <div className={s.caption}><b>{picked.name}</b></div> : null}
      </div>
      {mode === 'lineup' ? <LineUp siblings={item.siblings} current={ctx.page.key} ground={ground} zoom={zoom} onScale={setScale} media={ctx.media} onOpen={(k) => ctx.open('asset', k)} />
        : mode === 'flip' && numbered ? (
          <div className={s.stage} data-ground={ground} data-role="asset-flip">
            <div className={s.flip}>
              <ClipPlayer kind="frames" src="" label={`${item.title}, ${numbered.pictures.length} numbered files`} frames={numbered.pictures.map((p) => ({ src: ctx.media(p.path), ms: FLIP_MS }))} />
            </div>
          </div>
        ) : <Stage picture={shown} src={ctx.media(shown.path)} ground={ground} zoom={zoom} onZoom={setZoom} onScale={setScale} />}
      {sets.length ? (
        <div className={s.sets} data-role="asset-sets">
          <div className={s.setTabs} role="group" aria-label="Files that belong with it">
            {sets.map((x) => <button key={x.key} type="button" aria-expanded={x.key === setKey} onClick={() => setSetKey(x.key === setKey ? undefined : x.key)}>{x.label}<i>{x.total ?? x.pictures.length}</i></button>)}
          </div>
          {/* How they were found, and that a folder holds more than this item: said where the files are. */}
          {set ? <p className={s.how}>{set.how}</p> : null}
          {set ? <div className={s.strip} key={set.key}>
            {own ? <><Thumb ground={ground} p={own} src={ctx.media(own.path, { w: 64 })} on={mode === 'one' && !picked} label={`${own.name}, this record's picture`} onPick={() => pick(null)} /><i className={s.rule} aria-hidden="true" /></> : null}
            {set.pictures.map((p) => <Thumb key={`${p.path}#${p.cell?.index ?? ''}`} ground={ground} p={p} src={ctx.media(p.path, { w: p.cell ? 64 / (p.cell.show[2] - p.cell.show[0]) : 64 })} on={mode === 'one' && picked?.path === p.path && picked.cell?.index === p.cell?.index} onPick={() => pick(p)} />)}
          </div> : null}
        </div>
      ) : <span hidden />}
    </div>
  );
}
