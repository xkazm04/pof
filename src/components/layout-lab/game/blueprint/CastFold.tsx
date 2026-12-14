import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { ArrowRight, ArrowUpRight, ChevronRight, Info, Maximize, X } from 'lucide-react';
import { Button } from '@/components/layout-lab/ui/Button';
import type { CastGroup, CastPerson } from '@/lib/games/blueprint/cast';
import { caption, facets, filters, role, sheetFor, two } from './castModel';
import { Back, Face, Facts, Find, Legend, Pager, Pips, SheetLink, Stand, useCast } from './CastParts';
import { keyAction } from './keys';
import { WindowList } from './widgets';

type Mode = 'act' | 'role';
type Slot = [string, number, number?];
type Cursor = { id: string; origin: string };

// The fold-out preserves page order, portrait width and relative panel weights.
const layouts: Record<Mode, Slot[][]> = {
  act: [
    [['prologue', 3], ['clock-out', 2], ['act1', 7]],
    [['act2', 4], ['act3', 5], ['act4', 5]],
    [['finale', 6], ['outside', 6]],
  ],
  role: [
    [['protagonist', 1, 1.8], ['soul', 4], ['boss', 4]],
    [['giver', 7], ['antagonist', 2, 2.4], ['voice', 2]],
    [['prologue', 2, 2.5], ['quest', 2, 2.2], ['setpiece', 5, 5.7]],
  ],
};

function Tile({ person, group, stamp, active = false, focusable = true }: {
  person: CastPerson; group?: CastGroup | undefined; stamp?: boolean; active?: boolean; focusable?: boolean;
}) {
  const { index } = useCast();
  const link = person.links.find(l => l.act === group?.id);
  const empty = index.art(person).length === 0;
  const frame = stamp ? 'stamp' : 'cast-card panel';
  return <SheetLink className={frame + (active ? ' active' : '') + (stamp && empty ? ' no-art' : '')}
    data-role={stamp ? 'stamp' : 'card'} data-person={person.id} data-origin={group?.id ?? ''}
    to={sheetFor(person, 'lore', stamp ? undefined : group)} tabIndex={focusable ? 0 : -1}>
    <span className={stamp ? 'image-box' : 'card-art' + (empty ? ' no-art' : '')}
      data-role={stamp ? 'thumbnail' : 'card-image'}>
      <Face person={person} /><Pips person={person} />
    </span>
    {stamp ? <><span className="stamp-name" aria-hidden>{caption(person)}</span>
      <span className="sr">{person.name}</span></> : <>
      <span className="card-text"><span className="eyebrow">{role(person)}</span>
        <strong data-role="card-name">{person.name}</strong>{person.alias && <span>{person.alias}</span>}
        <span>{link ? <><b>{link.source}</b> · {link.detail}</> : person.summary}</span>
      </span><ChevronRight className="icon" size={16} />
    </>}
  </SheetLink>;
}

// Arrow movement follows actual page geometry, including irregular group breaks.
function movePortrait(event: KeyboardEvent<HTMLElement>) {
  const action = keyAction('sheet', event);
  if (!action || !(event.target instanceof HTMLElement) || !event.target.matches('[data-person]')) return;
  const cards = event.currentTarget.querySelectorAll<HTMLElement>('[data-person]');
  let next: HTMLElement | undefined;
  if (action === 'first') next = cards[0];
  else if (action === 'last') next = cards[cards.length - 1];
  else {
    const from = event.target.getBoundingClientRect();
    const vertical = action === 'up' || action === 'down';
    const direction = action === 'previous' || action === 'up' ? -1 : 1;
    let best = Infinity;
    cards.forEach(el => {
      const r = el.getBoundingClientRect();
      const dx = (r.left + r.right - from.left - from.right) / 2;
      const dy = (r.top + r.bottom - from.top - from.bottom) / 2;
      const advance = (vertical ? dy : dx) * direction;
      const cost = advance + 2 * Math.abs(vertical ? dx : dy);
      if (advance > 6 && cost < best) { best = cost; next = el; }
    });
  }
  event.preventDefault();
  next?.focus();
}

function Cards({ people, group, active, stamps = false }: {
  people: CastPerson[]; group?: CastGroup; active?: string | undefined; stamps?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [cursor, setCursor] = useState(-1);
  const [columns, setColumns] = useState(2);
  const large = stamps || people.length > 6;
  useLayoutEffect(() => {
    if (cursor < 0) return;
    root.current?.querySelector<HTMLElement>('[data-person][tabindex="0"]')?.focus({ preventScroll: true });
  }, [cursor]);
  useLayoutEffect(() => {
    if (!root.current || !large) return;
    const observer = new ResizeObserver(entries => {
      const width = entries[0]?.contentRect.width;
      const minimum = stamps ? 76 : 372;
      if (width) setColumns(Math.max(1, Math.min(stamps ? 7 : 4, Math.floor(width / minimum))));
    });
    observer.observe(root.current);
    return () => observer.disconnect();
  }, [large, stamps]);

  if (!people.length) return <div className="empty" role="status">No matching cast sheets. Try another filter or search term.</div>;
  const render = (person: CastPerson, i: number) => <Tile key={person.id} person={person} group={group}
    stamp={stamps} active={person.id === active} focusable={!large || i === Math.max(0, cursor)} />;
  if (!large) return <div className="cast-cards">{people.map(render)}</div>;

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    const action = keyAction('sheet', event);
    if (!action || !(event.target instanceof HTMLElement)) return;
    const person = event.target.dataset.person;
    const pos = people.findIndex(p => p.id === person);
    if (pos < 0) return;
    const moves: Record<string, number> = {
      first: 0, last: people.length - 1, previous: pos - 1, next: pos + 1, up: pos - columns, down: pos + columns,
    };
    const next = moves[action];
    if (next === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    if (!people[next]) return;
    if (next === cursor) {
      root.current?.querySelector<HTMLElement>('[data-person][tabindex="0"]')?.focus();
      return;
    }
    setCursor(next);
  }
  return <div className={stamps ? 'cast-window stamp-window' : 'cast-window'} ref={root} onKeyDown={navigate}>
    <WindowList items={people} columns={columns} height={stamps ? 166 : 544} rowHeight={stamps ? 83 : 180}
      active={cursor} render={render} />
  </div>;
}

function GroupTitle({ group, cols = 0 }: { group: CastGroup; cols?: number }) {
  return <h2><SheetLink className="page-heading" to={{ group: group.id }}>
    {cols ? <><strong>{group.name}</strong><span>{group.ids.length}</span>
      {group.length && cols >= 3 && <small>{group.length}</small>}</> : group.name}
    <ArrowUpRight className="icon" size={16} /></SheetLink></h2>;
}

function FoldRows({ mode, active, focus }: { mode: Mode; active: Cursor; focus: Cursor | null }) {
  const { index } = useCast();
  const groups = mode === 'act' ? index.acts : index.groups;
  const templates = layouts[mode].map(row => row.map(([id, cols, weight]) =>
    ({ id: mode === 'act' ? id : 'role-' + id, cols, weight: weight ?? cols })));
  const extra = groups.filter(g => !templates.flat().some(t => t.id === g.id));
  if (extra.length) templates.push(extra.map(g => ({ id: g.id, cols: 4, weight: 4 })));
  const primary = active.origin || groups.find(g => g.ids.some(id => id === active.id))?.id;
  return templates.map((row, i) => <div key={i} className="fold-row">
    {row.map(({ id, cols, weight }) => {
      const group = groups.find(g => g.id === id);
      if (!group) return null;
      const people = index.members(group);
      const height = Math.ceil(people.length / cols);
      const style = { '--rows': height, '--cols': cols, '--weight': weight } as CSSProperties;
      const current = focus?.origin === id ? focus.id : people[0]?.id;
      return <section key={id} className={'fold-page panel' + (id === 'outside' ? ' unplaced' : '')} style={style}>
        <GroupTitle group={group} cols={cols} />
        {height <= 3 ? <div className="stamps">{people.map(person =>
          <Tile key={person.id} stamp person={person} group={group} focusable={person.id === current}
            active={primary === id && person.id === active.id} />)}</div>
          : <Cards group={group} people={people} stamps active={primary === id ? active.id : undefined} />}
      </section>;
    })}
  </div>);
}

function SeedPages() {
  const { index, preview, evidence } = useCast();
  return <div className="seed-pages">
    <div className="seed-groups">{index.groups.map(g => <section key={g.id} className="seed-group">
      <GroupTitle group={g} />{index.members(g).map(person => <Tile key={person.id} person={person} />)}
    </section>)}</div>
    <div className="between"><h2>Concept studies</h2>
      <button className="link" onClick={() => evidence('characters', '')}>
        Character pipeline <ArrowRight size={16} className="icon" /></button></div>
    {index.gallery.length ? <div className="studies">
      {index.gallery.map((image, i) => <button key={image.file} className="study panel" onClick={() => preview(index.gallery, i)}>
        <picture><img src={image.thumbnail} alt="" /></picture>
        <span>{index.owner(image)} · {image.title}<Maximize size={16} className="icon" /></span>
      </button>)}</div> : <div className="empty" role="status">No concept studies on file.</div>}
  </div>;
}

export function Spread({ group }: { group: CastGroup }) {
  const { index } = useCast();
  const act = index.acts.includes(group);
  const groups = act ? index.acts : index.groups;
  const people = index.members(group);
  return <div className="spread">
    <aside className="spread-cover panel">
      <div className="eyebrow">Cast page · {two(groups.indexOf(group) + 1)} / {two(groups.length)}</div>
      <h1>{group.name}</h1>
      <p>{!act ? 'Grouped by role in the cast and supporting material.'
        : group.id === 'outside' ? 'No act placement is proposed for these sheets.'
        : 'Proposed placements from project sources.' + (group.length ? ' Planned length ' + group.length + '.' : '')}</p>
      <Facts pairs={[['Sheets', people.length], ...facets.map((f): [string, string] =>
        [f.name + ' on file', people.filter(f.onFile).length + ' / ' + people.length])]} />
      <Pager items={groups} selected={group} to={g => ({ group: g.id })} label="Cast pages" />
      <Back />
    </aside>
    <section className="spread-grid" onKeyDown={movePortrait}>
      <div className="between"><Legend /><span>Dashed figures are illustrative</span></div>
      <Cards key={group.id} people={people} group={group} />
    </section>
  </div>;
}

export function useFold(game: CastPerson['game']) {
  const [query, change] = useState('');
  const [filter, select] = useState('all');
  const [mode, group] = useState<Mode>(game === 'gtai' ? 'act' : 'role');
  const [cursor, highlight] = useState<Cursor | null>(null);
  function reset(next: Mode = mode) {
    group(next);
    change('');
    select('all');
    highlight(null);
  }
  return { mode, query, filter, cursor, change, select, highlight, reset };
}

export function Fold({ state, tools }: { state: ReturnType<typeof useFold>; tools: React.ReactNode }) {
  const { game, index, open } = useCast();
  const { mode, query, filter, cursor, change, select, highlight, reset } = state;
  const [focus, setFocus] = useState<Cursor | null>(null);
  const pages = useRef<HTMLDivElement>(null);
  const selected = useMemo(() => index.match(query, filter), [index, query, filter]);
  const person = selected.find(p => p.id === cursor?.id) ?? selected[0];
  const filtering = !!query.trim() || filter !== 'all';
  const grouped = game === 'gtai' && !filtering;
  const totals = useMemo(() => filters.filter(f => !f.gtai || game === 'gtai')
    .map(f => ({ ...f, total: index.people.filter(f.test).length })), [game, index]);
  const registered = totals.find(f => f.id === 'registry')?.total ?? index.people.filter(p => !p.extra).length;
  const sets = totals.find(f => f.id === 'pieces')?.total ?? 0;
  const others = index.people.length - registered - sets;
  const summary = game === 'gtai'
    ? registered + ' registered · ' + others + ' additional · ' + sets + ' set pieces'
    : registered + ' characters · ' + others + ' pipeline exemplar';
  function activate(el: EventTarget, keyboard: boolean) {
    if (!(el instanceof HTMLElement || el instanceof SVGElement)) return;
    const tile = el.closest<HTMLElement>('[data-person]');
    if (!tile?.dataset.person) return;
    const next = { id: tile.dataset.person, origin: tile.dataset.origin ?? '' };
    if (next.id !== cursor?.id || next.origin !== cursor.origin) highlight(next);
    if (keyboard) setFocus(next);
  }
  return <>
    <div className="subhead cast-tools" data-role="toolbar">
      {tools}
      {game === 'gtai' && <div className="modes" role="group" aria-label="Group sheets">
        {(['act', 'role'] as const).map(m => <Button className="btn" current={mode === m} key={m}
          onClick={() => reset(m)}>By {m}</Button>)}
      </div>}
      <Find label="Find a character" query={query} change={change} onKeyDown={event => {
        const action = keyAction('search', event);
        if (!person || (action !== 'next' && action !== 'open')) return;
        event.preventDefault();
        if (action === 'open') open(sheetFor(person));
        else (pages.current?.querySelector<HTMLElement>('.active') ??
          pages.current?.querySelector<HTMLElement>('[data-person][tabindex="0"]'))?.focus();
      }} />
      <select aria-label="Filter cast" value={filter} onChange={event => select(event.target.value)}>
        {totals.map(f => <option value={f.id} key={f.id}>{f.label} ({f.total})</option>)}
      </select>
    </div>
    <div className="folio">
      {person ? <Stand person={person} /> : <aside className="stand panel"><div className="empty">No sheet selected.</div></aside>}
      <section className="fold" aria-label="Group pages">
        <div className="fold-title"><h1 data-role="cast-title">Cast sheets <b>{index.people.length}</b></h1>
          <span>{summary}</span><Legend /></div>
        <div ref={pages} className={'pages' + (grouped ? ' index-grid' : '')} data-mode={mode}
          onFocus={e => activate(e.target, true)} onPointerOver={e => {
            if (e.pointerType === 'mouse') activate(e.target, false);
          }} onKeyDown={movePortrait}>
          {grouped && person ? <FoldRows mode={mode} focus={focus} active={cursor ?? { id: '', origin: '' }} />
            : !filtering && index.people.length <= 6 ? <SeedPages /> : <>
              <div className="between filter-info"><b role="status">{selected.length} {selected.length === 1 ? 'match' : 'matches'}</b>
                <button className="link" onClick={() => reset()}>Clear filters <X size={16} className="icon" /></button></div>
              <Cards key={query + '/' + filter} people={selected} active={person?.id} />
            </>}
        </div>
        <div className="fold-foot"><span><Info size={16} className="icon" />
          {game === 'pof' ? 'Grouped by character pipeline role.'
            : mode === 'act' ? 'Act placements are proposed. Open a page heading for sources.'
              : 'Roles include quest extras, prologue cast and set pieces.'}</span>
          <span><i /> Dashed figures are illustrative.</span></div>
      </section>
    </div>
  </>;
}
