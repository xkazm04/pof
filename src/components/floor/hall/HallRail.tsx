/**
 * The Hall's queue rail (prototype `hall.js` `railTop` / `subrail` / `list` / `image`): search (`/`), the category
 * select, the section filters with counts, the grouped rows with thumbnails, and "With agents".
 */
import { useEffect, useRef, type RefObject } from 'react';
import type { Docket, Entry } from './docket';
import type { Draft } from './reply';
import { accepts, baseOf, categoriesOf, filterNames, isDefaultView, type HallView, type RailModel } from './queue';
import { Icon } from './Icon';
import { count } from './format';
import css from './Rail.module.css';
import ui from './ui.module.css';
import { Tooltip } from '@/components/ui/Tooltip';

export interface RailProps {
  docket: Docket;
  view: HallView;
  rail: RailModel;
  active: Entry | undefined;
  done: ReadonlyMap<string, string>;
  drafts: Readonly<Record<string, Draft>>;
  areas: { id: string; label: string }[];
  searchRef: RefObject<HTMLInputElement | null>;
  picture: (e: Entry) => { src: string; real: boolean };
  onView: (patch: Partial<HallView>) => void;
  onRow: (id: string) => void;
  onWithAgents: () => void;
  onSession: () => void;
  /** What came since the owner last looked, and the way to take every such mark away. */
  news: ReadonlySet<string>;
  onSeen: () => void;
  /** The stale checks a recheck can still be asked for, and the way to ask for all of them. */
  rechecks: number;
  /** Something waits outside the queue: story holes or unread lore (`HoleLine`), or recordings (`TakeLine`). */
  alsoWaits?: boolean;
  sending: boolean;
  onRechecks: () => void;
  /** The listed questions nobody drafted, and the way to leave several of them to the agent at once. */
  undrafted: number;
  onLeave: () => void;
}

function Thumb({ e, picture }: { e: Entry; picture: RailProps['picture'] }) {
  const p = picture(e);
  return (
    <span className={`${css.thumb} ${p.real ? css.real : css.sym}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- game media and theme art, served as files */}
      <img alt="" src={p.src} loading="lazy" />
      {p.real && e.variants.some((v) => v.clip) ? <Icon name="play" size={14} /> : null}
    </span>
  );
}

const hasDraft = (q: Draft | undefined) => !!q && (!!q.pick || !!q.note.trim() || Object.keys(q.marks).length > 0 || Object.values(q.notes).some((n) => n.trim()));

export function HallRail({ docket: d, view: v, rail, active, done, drafts, areas, searchRef, picture, onView, onRow, onWithAgents, onSession, news, onSeen, rechecks, alsoWaits, sending, onRechecks, undrafted, onLeave }: RailProps) {
  const doneSet = new Set(done.keys());
  const cats = categoriesOf(d, v.tab, doneSet, areas);
  const filters = filterNames(d, v, news);
  const base = baseOf(d, v.tab, doneSet);
  const listRef = useRef<HTMLDivElement>(null);
  const activeId = active?.id;
  useEffect(() => {
    const el = activeId ? listRef.current?.querySelector('[aria-current="true"]') : null;
    if (el && 'scrollIntoView' in el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  return (
    <aside className={css.rail} aria-label="Hall queue">
      <div className={css.searchbar}>
        <label>
          <Icon name="search" size={18} />
          <input ref={searchRef} type="search" autoComplete="off" spellCheck={false} aria-label="Search all Hall records" placeholder="Search the Hall"
            value={v.search} onChange={(ev) => onView({ search: ev.target.value, id: '' })} />
          <kbd>/</kbd>
        </label>
        {cats.length ? (
          <Tooltip content="Filter list">
          <label className={`${ui.btn} ${css.sort} ${v.area ? css.isset : ''}`}>
            <Icon name="filter" size={20} />
            <select aria-label="Filter list" value={v.area} onChange={(ev) => onView({ area: ev.target.value, search: '', id: '' })}>
              <option value="">All {v.tab === 'queue' ? 'groups' : v.tab === 'ops' ? 'kinds' : 'areas'}</option>
              {cats.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
            </select>
          </label>
          </Tooltip>
        ) : null}
      </div>
      {v.search ? (
        <div className={css.found}>{count(rail.visible.length, 'result')} across the Hall
          <button type="button" className={`${ui.btn} ${ui.sq}`} aria-label="Clear search" onClick={() => onView({ search: '', id: '' })}><Icon name="close" /></button>
        </div>
      ) : null}
      {!v.search && v.area ? (
        <div className={css.found}>{d.areaName(v.area) ?? v.area}
          <button type="button" className={`${ui.btn} ${ui.sq}`} aria-label="Clear filters" onClick={() => onView({ area: '', filter: 'all' })}><Icon name="close" /></button>
        </div>
      ) : null}
      {filters.length ? (
        <div className={css.filters} role="group" aria-label="Filters">
          {filters.map(([k, n]) => (
            <button key={k} type="button" className={ui.btn} aria-pressed={v.filter === k} onClick={() => onView({ filter: k, id: '' })}>
              {n} {base.filter((e) => accepts(d, v.tab, e, k, doneSet, news)).length}
            </button>
          ))}
        </div>
      ) : null}
      {v.tab === 'queue' && v.filter === 'new' && !v.search && news.size ? (
        <div className={css.bulk}>
          <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={onSeen}><Icon name="check" size={16} /> Mark all as seen</button>
        </div>
      ) : null}
      {!v.search && rechecks ? (
        <div className={css.bulk}>
          <button type="button" className={`${ui.btn} ${ui.bordered}`} data-testid="hall-rechecks" disabled={sending} onClick={onRechecks}>
            <Icon name="reset" size={16} /> Request {count(rechecks, 'recheck')}
          </button>
        </div>
      ) : null}
      {undrafted > 1 ? (
        <div className={css.bulk}>
          <button type="button" className={`${ui.btn} ${ui.bordered}`} data-testid="hall-leave" disabled={sending} onClick={onLeave}>
            <Icon name="agent" size={16} /> Leave open questions to the agent
          </button>
        </div>
      ) : null}
      <div ref={listRef} className={`${css.list} ${ui.scroll}`}>
        {rail.groups.length ? rail.groups.map((g) => (
          <section key={g.label}>
            <div className={`${ui.label} ${css.group}`}>{g.label} <span>{g.entries.length}</span></div>
            {g.entries.map((e) => {
              const cur = e === active;
              const rec = done.get(e.id);
              let sub = v.tab === 'decisions' && !v.search ? e.state + (e.exploration ? ` · ${count(e.rounds.length, 'round')}` : '') : e.sub;
              if (rec) sub = `Recorded · ${rec}`;
              else if (hasDraft(drafts[e.id])) sub = `Unsent draft · ${sub}`;
              else if (news.has(e.id)) sub = `New · ${sub}`;
              const settled = (e.kind === 'decision' && !!e.decision?.settled && !e.fresh) || (e.kind === 'voice' && e.voice?.state === 'picked') || !!rec;
              return (
                <button key={e.id} type="button" className={`${ui.btn} ${css.item}`} data-role="hall-docket-item" data-entry={e.id}
                  aria-current={cur} tabIndex={cur ? 0 : -1} onClick={() => onRow(e.id)}>
                  <Thumb e={e} picture={picture} />
                  <span className={css.txt}><b>{e.name}</b><span>{sub}</span></span>
                  {cur ? <Icon name="right" size={17} /> : settled ? <Icon name="check" size={16} /> : null}
                </button>
              );
            })}
          </section>
        )) : (
          <div className={css.none}>
            <Icon name="inbox" size={30} />
            <strong>{v.search ? 'No results' : !isDefaultView(v) ? 'Nothing here' : alsoWaits ? 'Nothing else in the queue' : 'All caught up'}</strong>
            {isDefaultView(v)
              ? <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={onSession}>View session</button>
              : <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={() => onView({ filter: 'all', area: '', search: '' })}>Clear filters</button>}
          </div>
        )}
      </div>
      {d.agentOps.length ? (
        <button type="button" className={`${ui.btn} ${css.with}`} onClick={onWithAgents}>
          <Icon name="agent" size={18} /> With agents <b>{d.agentOps.length}</b><Icon name="right" size={15} />
        </button>
      ) : null}
    </aside>
  );
}
