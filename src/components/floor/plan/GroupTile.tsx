'use client';

/**
 * A group at the Overview zoom: the rooms fold into their group's footprint, with the group's picture, its name and an
 * honest summary. What the card shows is fitted by measure (`groupFit.ts`).
 */
import { memo, useMemo, type CSSProperties } from 'react';
import g from './Group.module.css';
import { Swatch } from './bars';
import { ArtImg } from './pictures';
import { CW } from './draft';
import { groupAria, groupFacts, groupSpec } from './groupFit';
import { AREA_STATE } from '@/lib/floor/states';
import type { GroupShape } from './groups';
import type { ArtResolver } from './symbols';
import type { GroupBox } from './snapshot';
import type { Measure } from './text';
import type { RoomFlags } from './types';

export interface GroupInfo { id: string; label: string; long: string }

export interface GroupTileProps {
  G: GroupShape;
  info: GroupInfo;
  box: GroupBox;
  measure: Measure;
  art: ArtResolver;
  flags: ReadonlyMap<string, RoomFlags>;
  /** Rooms of this group that changed since the owner last looked. */
  news?: number;
  tabbable: boolean;
  onOpen: (group: string) => void;
  /** `visible`: the focus came from the keyboard. */
  onFocusGroup: (group: string, visible: boolean) => void;
}

function GroupTileImpl({ G, info, box, measure, art, flags, news = 0, tabbable, onOpen, onFocusGroup }: GroupTileProps) {
  const changed = news ? `${news} ${news === 1 ? 'room' : 'rooms'} changed` : '';
  const f = useMemo(() => groupFacts(G.rooms, flags), [G, flags]);
  const c = useMemo(() => groupSpec(info.label, f, box.cw, box.ch, measure), [info, f, box, measure]);
  const b = G.b, R = G.rect;
  const style = { '--x': b.x0, '--y': b.y0, '--w': b.x1 - b.x0, '--h': b.y1 - b.y0 } as CSSProperties;
  const cardStyle = { '--rx': R.x - b.x0, '--ry': R.y - b.y0, '--rw': R.w, '--rh': R.h } as CSSProperties;
  return (
    <div className={g.grp} style={style} data-wing={G.group}>
      <svg className={g.shape} viewBox={[b.x0 * CW, b.y0, (b.x1 - b.x0) * CW, b.y1 - b.y0].join(' ')} preserveAspectRatio="none" aria-hidden="true">
        <path className={g.shadow} transform="translate(0.02 0.05)" d={G.path} />
        <path className={g.fill} d={G.path} onClick={() => onOpen(G.group)} />
      </svg>
      <button type="button" className={g.card} style={cardStyle} data-role="l0-group-tile" data-group={G.group} data-col={!c.row || !!c.tiny || undefined} data-tiny={c.tiny ? true : undefined}
        tabIndex={tabbable ? 0 : -1} aria-label={`${groupAria(info.long, f)}${changed ? ` ${changed}.` : ''} Opens the wing.`} onClick={() => onOpen(G.group)} onFocus={(e) => onFocusGroup(G.group, e.currentTarget.matches(':focus-visible'))}>
        {news > 0 && <span className={g.news} aria-hidden="true">{c.tiny ? '' : changed}</span>}
        {c.pic > 0 && <span className={g.pic} style={{ width: c.pic, height: c.pic }}><ArtImg art={art} symbol={`group-${G.group}`} /></span>}
        <span className={g.text}>
          <span className={g.name} style={{ fontSize: c.name }}>{c.tiny === 'letter' ? info.label.charAt(0) : info.label}</span>
          {c.sum && <span className={g.sum}>{c.sum}</span>}
          {c.uncounted && <span className={g.none}>{c.uncounted}</span>}
          {c.needs && <span className={g.you}><i>!</i>{c.needs}</span>}
          {c.census && <span className={g.census}>{f.census.map((x) => <span key={x.state}><Swatch state={x.state} className={g.sw} />{AREA_STATE[x.state].glyph} {x.n}</span>)}</span>}
          {c.held && <span className={g.held}><i>{'\u2192'}</i>{c.held}</span>}
        </span>
      </button>
    </div>
  );
}

export const GroupTile = memo(GroupTileImpl);
