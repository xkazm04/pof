/**
 * A story room's overview (the prototype's `room.js` `acts`): one line per act with its number, title and Open map
 * cue (when the act has a quest map), the sequence of its beats in source order (each a mark you can locate), and
 * its incomplete count over a done / partial / missing / unknown bar. Selecting an act browses its rows.
 */
import type { Entry, RoomIndex } from '../model/catalog';
import { rollupEntry } from '../model/catalog';
import { groupBy, label, pad2 } from '../model/text';
import { Icon } from '../parts/Icon';
import { StateDot } from '../parts/StateMark';
import s from './acts.module.css';

const BAR = ['done', 'partial', 'missing', 'unknown'] as const;

export interface ActsOverviewProps {
  idx: RoomIndex;
  acts: readonly Entry[];
  sel: string | null;
  hasMap: (d: Entry) => boolean;
  onOpenMap: (d: Entry) => void;
  onAct: (act: string) => void;
  onBeat: (d: Entry) => void;
  describe: (d: Entry) => string;
}

export function ActsOverview({ idx, acts, sel, hasMap, onOpenMap, onAct, onBeat, describe }: ActsOverviewProps) {
  return (
    <div className={s.scroll}>
      <div className={s.grid}>
        <div className={`${s.line} ${s.heading}`}><span>Act</span><span>Story</span><span>Sequence in source order</span><span>Incomplete</span></div>
        {acts.map((d) => {
          const act = typeof d.row.act === 'string' ? d.row.act : '';
          const children = idx.storyEntries.filter((x) => x.row.act === act);
          const open = children.filter((x) => x.gap).length;
          const tally = new Map<string, number>(groupBy(children, rollupEntry).map(([k, v]) => [k, v.length]));
          const part = (k: string) => tally.get(k) ?? 0;
          const minutes = typeof d.row.minutes === 'number' ? `${d.row.minutes} min` : '';
          const kinds = groupBy(children, (x) => String(x.row.kind ?? '')).map(([k, arr]) => `${arr.length} ${label(k).toLowerCase()}${arr.length === 1 ? '' : 's'}`);
          const map = hasMap(d);
          return (
            <div key={d.id} className={`${s.line}${sel === d.id ? ` ${s.picked}` : ''}`} data-key={d.index}>
              <button type="button" className={s.num} onClick={() => (map ? onOpenMap(d) : onAct(act))}>{pad2(idx.acts.indexOf(d) + 1)}</button>
              <button type="button" className={s.title} onClick={() => (map ? onOpenMap(d) : onAct(act))}>
                <b>{d.name}{map && <em className={s.mapLaunch}><Icon name="open" size={13} />Open map</em>}</b>
                <span>{d.sub}</span>
              </button>
              <div className={s.sequence}>
                {children.map((x) => {
                  const st = rollupEntry(x);
                  return (
                    <button key={x.id} type="button" data-state={st} aria-label={x.name} data-hint={`${label(String(x.row.kind ?? ''))} \u00B7 ${x.name}\n${describe(x)}`} onClick={() => onBeat(x)}>
                      <StateDot state={st} />
                    </button>
                  );
                })}
                <small>{[minutes, ...kinds].filter(Boolean).join(' \u00B7 ')}</small>
              </div>
              <button
                type="button"
                className={s.count}
                title={`${part('done')} done \u00B7 ${part('partial')} partial \u00B7 ${part('missing')} to do \u00B7 ${part('unknown')} unknown, of ${children.length}. Browse the act\u2019s rows`}
                onClick={() => onAct(act)}
              >
                <span className={s.bar} aria-hidden="true">
                  {BAR.map((k) => (part(k) ? <i key={k} data-state={k} style={{ flex: part(k) }} /> : null))}
                </span>
                <span className={s.n}><b>{open}</b>{` / ${children.length} open`}</span>
                <Icon name="right" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The legend under the acts: the roll-up states that occur. */
export const actLegend = (idx: RoomIndex) => (['missing', 'partial', 'done', 'unknown', 'n/a'] as const).filter((st) => idx.storyEntries.some((d) => rollupEntry(d) === st));
