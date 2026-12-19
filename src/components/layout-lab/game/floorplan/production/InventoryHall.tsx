'use client';

/**
 * The Art or Sound hall: one shelf per kind the room's groups name (`ART_KINDS`: districts and environments, props and
 * vehicles, weapons, HUD, store and marketing art, effects; `SOUND_KINDS`: music, sound effects, ambience, voice), in
 * that order. Art is a gallery: every item is a picture tile (or a dashed slot naming it when no picture is written),
 * with its state as a corner mark. Sound items are rows with their state. An item opens its picture large, its state,
 * group, act and note in the third layer.
 */
import { useState } from 'react';
import type { InventoryGroup, InventoryItem, Production } from '@pof-std/contracts';
import { ViewImage } from '../blocks/ViewImage';
import { EMPTY_TALLY, addTally, shelvesOf, type KindShelf } from '../productionModel';
import { CoverageBar, ratio, tallyWords } from './CoverageBar';
import { COVERAGE_WORD } from './CoverageList';
import { FpModal } from './FpModal';

interface Pick { it: InventoryItem; group: InventoryGroup }

function ArtTile({ x, onOpen }: { x: Pick; onOpen: () => void }) {
  const { it } = x;
  return (
    <li className="fp-art" data-s={it.state}>
      <button type="button" className="fp-art-hit focus-ring" onClick={onOpen} aria-label={`${it.name}: ${COVERAGE_WORD[it.state]}. Open.`}>
        <span className="fp-art-pic" aria-hidden>
          {it.image ? <ViewImage refTo={it.image} alt="" width={176} height={112} />
            : <span className="fp-art-nopic">no picture yet</span>}
          <i className="fp-covdot" data-s={it.state} />
        </span>
        <span className="fp-art-name">{it.name}</span>
      </button>
    </li>
  );
}

function SoundRow({ x, onOpen }: { x: Pick; onOpen: () => void }) {
  const { it } = x;
  return (
    <li className="fp-snd" data-s={it.state}>
      <button type="button" className="fp-snd-hit focus-ring" onClick={onOpen} aria-label={`${it.name}: ${COVERAGE_WORD[it.state]}. Open.`}>
        <i aria-hidden className="fp-covdot" data-s={it.state} />
        <span className="fp-snd-name">{it.name}</span>
        <span className="fp-snd-note">{it.note ?? ''}</span>
      </button>
    </li>
  );
}

function Shelf({ s, art, onOpen }: { s: KindShelf; art: boolean; onOpen: (x: Pick) => void }) {
  const missing = art ? s.items.filter((x) => !x.it.image).length : 0;
  return (
    <section className="fp-shelf" aria-label={s.label} data-kind={s.kind}>
      <h4 className="fp-shelf-h">
        <b>{s.label}</b>
        <span className="fp-mono">{ratio(s.tally)}</span>
        <CoverageBar t={s.tally} label={s.label} size="sm" />
        {missing > 0 && <span className="fp-shelf-aside">{missing} without a picture</span>}
      </h4>
      <ul className={art ? 'fp-artgrid' : 'fp-sndgrid'}>
        {s.items.map((x, i) => (art ? <ArtTile key={i} x={x} onOpen={() => onOpen(x)} /> : <SoundRow key={i} x={x} onOpen={() => onOpen(x)} />))}
      </ul>
    </section>
  );
}

export function InventoryHall({ p, room, label }: { p: Production | undefined; room: 'art' | 'sound'; label: string }) {
  const [open, setOpen] = useState<Pick | null>(null);
  const shelves = shelvesOf(p, room);
  const actLabel = new Map((p?.acts ?? []).map((a) => [a.id, a.label]));
  if (!shelves.length) {
    return <p className="fp-not-drawn" data-testid="fp-inv-empty">Nothing in {label} is tracked yet: Claude Code writes it with setProduction (inventory, each group with its kind).</p>;
  }
  const all = shelves.reduce((t, s) => addTally(t, s.tally), EMPTY_TALLY);
  const art = room === 'art';
  return (
    <div className="fp-invhall" data-testid={`fp-inv-hall-${room}`}>
      <div className="fp-prod-sum">
        <span className="fp-prod-big"><b>{all.done}</b>/{all.total}<span>{tallyWords(all).replace(/^\d+ of \d+ /, '')}</span></span>
        <span className="fp-prod-facet fp-prod-wide"><CoverageBar t={all} label={label} /></span>
      </div>
      {shelves.map((s) => <Shelf key={s.kind} s={s} art={art} onOpen={setOpen} />)}
      {open && (
        <FpModal open onClose={() => setOpen(null)} title={open.it.name} wide={art && !!open.it.image}>
          <div className="fp-itemmodal">
            {open.it.image && <ViewImage refTo={open.it.image} alt={open.it.name} width={760} height={428} />}
            <dl className="fp-runmodal">
              <dt>State</dt><dd>{COVERAGE_WORD[open.it.state]}</dd>
              <dt>Group</dt><dd>{open.group.label}</dd>
              {open.it.act && <><dt>Act</dt><dd>{actLabel.get(open.it.act) ?? open.it.act}</dd></>}
              <dt>Note</dt><dd>{open.it.note ?? '—'}</dd>
              {open.it.image && <><dt>File</dt><dd className="fp-mono">{'path' in open.it.image ? open.it.image.path : open.it.image.asset}</dd></>}
            </dl>
          </div>
        </FpModal>
      )}
    </div>
  );
}
