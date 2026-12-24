/**
 * One option of a Studio round (prototype `hall.js` `studioTile`), in the round's layout: a row of up to three, a
 * four-up with estimates, a board of six or more. Clips play through the shared `ClipPlayer` on the round's one clock.
 */
import ClipPlayer from '../media/ClipPlayer';
import { hasVisual, type Variant } from './docket';
import { Icon } from './Icon';
import { OptionActions } from './OptionActions';
import { Prose } from './Prose';
import { Badges, Marks, PickButton, type MatterProps } from './parts';
import m from './Matters.module.css';
import ui from './ui.module.css';
import { Tooltip } from '@/components/ui/Tooltip';

/** The widest a tile is drawn in a row; the loupe asks for the full picture. */
const TILE_W = 384;

interface TileProps extends Pick<MatterProps, 'q' | 'media' | 'pick' | 'compare' | 'update' | 'edit' | 'clips'> {
  v: Variant; i: number; total: number; pics: number;
}

function TileMedia({ v, media, compare, clips }: Pick<TileProps, 'v' | 'media' | 'compare' | 'clips'>) {
  const pic = v.cover;
  if (!pic && !v.clip) return null;
  const stamp = pic?.posterCaveat ? 'Loading screen only' : v.media.length > 1 && !v.clip ? `${v.media.length} images` : v.spike && !v.clip ? 'Poster' : '';
  if (v.clip) {
    return (
      <div className={m.tilemedia}>
        <div className={m.cliphost}>
          <ClipPlayer src={media(v.clip.path)} kind="video" label={`${v.ref} · ${v.summary}`} poster={pic ? media(pic.path, TILE_W) : undefined}
            provenance={pic?.poster ? `Poster: ${pic.poster}` : undefined} syncGroup={clips.group} />
          <button type="button" className={ui.zoom} aria-label={`Inspect ${v.ref}`} onClick={() => compare(v.id, false)}><Icon name="expand" /></button>
        </div>
      </div>
    );
  }
  if (!pic) return null;
  return (
    <div className={m.tilemedia}>
      <button type="button" className={ui.photo} aria-label={`Inspect ${v.ref}`} onClick={() => compare(v.id, false)}>
        {/* eslint-disable-next-line @next/next/no-img-element -- Studio media served as a file */}
        <img src={media(pic.path, TILE_W)} alt={v.summary} />
        <span className={ui.zoom}><Icon name="expand" /></span>
        {stamp ? <span className={ui.stamp}>{stamp}</span> : null}
      </button>
    </div>
  );
}

const headline = (s: string) => s.split(':')[0];

export function VariantTile({ v, i, total, pics, q, media, pick, compare, update, edit, clips }: TileProps) {
  const chosen = q.mode === 'pick' && q.pick === v.id;
  const cls = `${ui.card} ${m.variant} ${chosen ? ui.chosen : ''}`;
  const visual = hasVisual(v);
  const role = visual ? 'hall-clip-variant' : undefined;
  const actions = <>{v.pickedEarlier ? <span className={ui.by}>Picked earlier</span> : null}<OptionActions v={v} /></>;
  if (visual && total === 4) {
    const hours = v.body?.match(/[\d–]+ agent hours/)?.[0];
    const mb = v.body?.match(/\d+ MB/)?.[0];
    return (
      <article className={cls} data-option={v.id} data-role={role}>
        <TileMedia v={v} media={media} compare={compare} clips={clips} />
        <div className={m.tilebody}>
          <div className={ui.between}><b className={`${ui.letter} ${m.letterSm}`}>{v.label}</b><Badges v={v} /></div>
          <Tooltip content={v.summary} multiline><button type="button" className={`${ui.btn} ${m.summary}`} onClick={() => compare(v.id, false)}>{headline(v.summary)}</button></Tooltip>
          {hours ? <span className={m.est}>{hours}{mb ? <><br />{mb}</> : null}</span> : null}
          {actions}
          <div className={m.fourfoot}>
            <PickButton id={v.id} n={i + 1} caption="Pick" pressed={chosen} onPick={pick} label={v.ref} className={m.pickSm} />
            <div className={m.marks}><Marks v={v} q={q} update={update} edit={edit} /></div>
          </div>
        </div>
      </article>
    );
  }
  if (visual && total >= 6) {
    return (
      <article className={cls} data-option={v.id} data-role={role}>
        <TileMedia v={v} media={media} compare={compare} clips={clips} />
        <Badges v={v} className={m.badgesOver} />
        <div className={m.boardby}>{actions}</div>
        <div className={m.boardfoot}>
          <b className={`${ui.letter} ${m.letterSm}`}>{v.label}</b>
          <Tooltip content={v.summary} multiline><button type="button" className={`${ui.btn} ${m.boardname}`} onClick={() => compare(v.id, false)}>{headline(v.summary)}</button></Tooltip>
          <PickButton id={v.id} n={i + 1} caption="Pick" pressed={chosen} onPick={pick} label={v.ref} className={m.pickSm} />
          <div className={m.marks}><Marks v={v} q={q} update={update} edit={edit} /></div>
        </div>
      </article>
    );
  }
  const compact = total > 3 && pics > 0;
  return (
    <article className={cls} data-option={v.id} data-role={role}>
      <TileMedia v={v} media={media} compare={compare} clips={clips} />
      <div className={m.tilebody}>
        <div className={ui.between}>
          <b className={`${ui.letter} ${m.letterSm}`}>{v.label}</b><Badges v={v} /><span className={ui.spacer} />
          <PickButton id={v.id} n={i + 1} caption="Pick" pressed={chosen} onPick={pick} label={v.ref} className={m.pickSm} />
        </div>
        <button type="button" className={`${ui.btn} ${m.summary}`} onClick={() => compare(v.id, false)}>{v.summary}</button>
        {!visual || total === 1 ? <Prose text={v.body} className={m.body} /> : null}
        {actions}
        {v.ownerNote ? <div className={ui.remark}>Your note · {v.ownerNote}</div> : null}
        <div className={m.tileactions}>
          <Marks v={v} q={q} update={update} edit={edit} />
          {!compact ? (
            <>
              <span className={ui.spacer} />
              <button type="button" className={`${ui.btn} ${ui.text}`} onClick={() => compare(v.id, false)}><Icon name="expand" size={15} /> Details</button>
            </>
          ) : null}
        </div>
      </div>
    </article>
  );
}
