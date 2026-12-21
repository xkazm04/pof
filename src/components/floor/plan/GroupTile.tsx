'use client';

/**
 * A group at the Overview zoom (prototype `app.js` `makeGroups` / `placeGroups` / `fitCard`): the rooms fold into
 * their group's footprint with the group picture and an honest summary. The card shows what fits, measured once per
 * size class (never per frame): the eyebrow goes first, then the pictures line, the flags and the census; the name
 * and the area count always stay.
 */
import { memo, useLayoutEffect, useRef, type CSSProperties } from 'react';
import g from './Group.module.css';
import { Swatch } from './bars';
import { ArtImg } from './pictures';
import { CW } from './draft';
import { AREA_STATE, AREA_STATES } from '@/lib/floor/states';
import type { ArtResolver } from './symbols';
import type { GroupShape } from './geometry';
import type { RoomFlags } from './types';

export interface GroupBox { cw: number; ch: number; key: string }
export interface GroupInfo { id: string; label: string; long: string }

function facts(G: GroupShape, flags: ReadonlyMap<string, RoomFlags>) {
  const census = Object.fromEntries(AREA_STATES.map((s) => [s, 0])) as Record<(typeof AREA_STATES)[number], number>;
  let steps = 0, proven = 0, blocked = 0, blockedRooms = 0, needs = 0, held = 0, pics = 0;
  for (const r of G.rooms) {
    census[r.s.state]++;
    if (r.s.steps?.length) { steps += r.s.steps.length; proven += r.s.steps.filter((x) => (x.level === 'R4' || x.level === 'R5') && x.state === 'reached').length; }
    if (r.s.blocked) { blocked += r.s.blocked; blockedRooms++; }
    const f = flags.get(r.id);
    if (f?.needs) needs++;
    if (f?.held) held++;
    pics += r.s.images.length;
  }
  return { census, areas: G.rooms.length - census.proposed, proposed: census.proposed, steps, proven, blocked, blockedRooms, needs, held, pics };
}

export interface GroupTileProps {
  G: GroupShape;
  info: GroupInfo;
  box: GroupBox;
  art: ArtResolver;
  flags: ReadonlyMap<string, RoomFlags>;
  tabbable: boolean;
  onOpen: (group: string) => void;
  onFocusGroup: (group: string) => void;
}

function GroupTileImpl({ G, info, box, art, flags, tabbable, onOpen, onFocusGroup }: GroupTileProps) {
  const card = useRef<HTMLButtonElement>(null);
  const f = facts(G, flags);
  const present = AREA_STATES.filter((k) => f.census[k]);
  const counted = f.census.measured + f.census.partial;
  const { cw, ch } = box;
  const row = cw >= ch * 1.2 && (cw >= 230 || ch < 150);
  const pic = row ? Math.min(ch * 0.82, cw * 0.32, 150) : Math.min(ch * 0.4, cw * 0.62, 120);
  const textW = row ? cw - pic - 38 : cw - 24;
  const gname = Math.max(20, Math.min(36, textW / (info.label.length * 0.56), ch * 0.4));

  // Measured, not guessed: drop parts until the card does not overflow (once per size class).
  useLayoutEffect(() => {
    const c = card.current;
    if (!c) return;
    const drops: string[] = [];
    let px = Math.max(34, pic);
    c.style.setProperty('--pic', `${px.toFixed(0)}px`);
    c.dataset.drop = '';
    const eye = c.querySelector<HTMLElement>(`.${g.eye}`);
    if (eye && eye.offsetHeight > 22) drops.push('no-eye');
    c.dataset.drop = drops.join(' ');
    const over = () => c.scrollHeight > c.clientHeight + 1 || c.scrollWidth > c.clientWidth + 1;
    for (const dname of ['no-eye', 'no-pics', 'no-att', 'no-sumx', 'no-census']) {
      if (!over()) break;
      if (!drops.includes(dname)) drops.push(dname);
      c.dataset.drop = drops.join(' ');
    }
    for (let j = 0; j < 4 && over() && px > 34; j++) { px = Math.max(34, px * 0.8); c.style.setProperty('--pic', `${px.toFixed(0)}px`); }
    if (over()) { drops.push('no-pic'); c.dataset.drop = drops.join(' '); }
  }, [box.key, pic]);

  const att: { k: string; t: string }[] = [];
  if (f.steps) att.push({ k: '', t: `${f.proven} of ${f.steps} steps proven` });
  if (f.blocked) att.push({ k: 'x', t: `\u00D7 ${f.blocked} blocked in ${f.blockedRooms} ${f.blockedRooms === 1 ? 'room' : 'rooms'}` });
  if (f.needs) att.push({ k: 'y', t: `! ${f.needs} needs you` });
  if (f.held) att.push({ k: '', t: `\u2192 an agent holds ${f.held}` });
  if (!att.length) att.push({ k: 'calm', t: 'nothing flagged' });
  const aria = `${info.long} group: ${f.areas} areas, ${counted} counted. ${present.map((k) => `${f.census[k]} ${AREA_STATE[k].word.toLowerCase()}`).join(', ')}. Press Enter to open the group.`;
  const b = G.b, R = G.rect;
  const style = { '--bx': b.x0, '--by': b.y0, '--bw': b.x1 - b.x0, '--bh': b.y1 - b.y0 } as CSSProperties;
  const cardStyle = { '--rx': R.x - b.x0, '--ry': R.y - b.y0, '--rw': R.w, '--rh': R.h, '--gname': `${gname.toFixed(0)}px` } as CSSProperties;
  const vb = [b.x0 * CW, b.y0, (b.x1 - b.x0) * CW, b.y1 - b.y0].join(' ');
  return (
    <div className={g.grp} style={style} data-wing={G.group}>
      <svg className={g.shape} viewBox={vb} preserveAspectRatio="none" aria-hidden="true">
        <path className={g.shadow} transform="translate(0.03 0.07)" d={G.path} />
        <path className={g.fill} d={G.path} />
      </svg>
      <button ref={card} type="button" className={g.card} style={cardStyle} data-role="l0-group-tile" data-group={G.group}
        data-col={!row || undefined} data-tight={ch < 96 || undefined} tabIndex={tabbable ? 0 : -1} aria-label={aria}
        onClick={() => onOpen(G.group)} onFocus={() => onFocusGroup(G.group)}>
        <span className={g.pic}><ArtImg art={art} symbol={`group-${G.group}`} /></span>
        <span className={g.text}>
          <span className={g.eye}><i aria-hidden="true">{info.label.charAt(0)}</i>{info.long}</span>
          <span className={g.name}>{info.label}</span>
          <span className={g.sum}>
            <b>{f.areas} {f.areas === 1 ? 'area' : 'areas'}</b>
            <span className={g.sumX}>{counted ? ` \u00B7 ${counted} counted` : ' \u00B7 none counted yet'}{f.proposed ? ` \u00B7 ${f.proposed} proposed` : ''}</span>
            <span className={g.sumG}> {'\u00B7'} {present.map((k) => `${AREA_STATE[k].glyph}\u2009${f.census[k]}`).join('  ')}</span>
          </span>
          {f.pics > 0 && <span className={g.pics}>{f.pics} of the game{'\u2019'}s own pictures</span>}
          <span className={g.census}>
            {present.map((k) => <span key={k} title={`${f.census[k]} ${AREA_STATE[k].word.toLowerCase()}`}><Swatch state={k} className={g.sw} />{AREA_STATE[k].glyph} {f.census[k]}</span>)}
          </span>
          <span className={g.att}>{att.map((a, i) => <span key={i} data-k={a.k}>{a.t}</span>)}</span>
        </span>
      </button>
    </div>
  );
}

export const GroupTile = memo(GroupTileImpl);
