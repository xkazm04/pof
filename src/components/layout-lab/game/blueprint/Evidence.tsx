'use client';
import { useMemo, useState } from 'react';
import { ChevronRight, Search } from 'lucide-react';
import { Button } from '@/components/layout-lab/ui/Button';
import { ChartLegend } from '@/components/ui/ChartLegend';
import { LADDER, READINESS_NAME, READINESS_MEANING } from '@/lib/status/readiness';
import { labHref } from '@/lib/shell/labRoute';
import type { CastData } from '@/lib/games/blueprint/cast';
import {
  coverageKeys, dimensions, filtersOf, lenses, matches, measure, outcomes, readings, records, stateOf,
  type Dimension, type Evidence, type Production, type Project, type Selection,
} from '@/lib/games/blueprint/production';
import { keyAction } from './keys';
import { EntryMark, words } from './marks';
import { Modal, WindowList } from './widgets';
import { coverUrl } from './Overview';

type Inspect = (target: Selection) => void;

function Method() {
  return <details>
    <summary>Readiness method</summary>
    <p>Only current named steps with output receive a reading. A blocked or waiting step has not earned the indicated rung. The checker, engine audit, execution evidence and bound reviews determine readiness.</p>
    <dl className="facts">{LADDER.map(r => <div key={r}><dt>{r} · {READINESS_NAME[r]}</dt><dd>{READINESS_MEANING[r]}</dd></div>)}</dl>
  </details>;
}

function breakdown(projects: Project[], lens: Dimension) {
  const states = new Set(projects.flatMap(p => records(p, lens).flatMap(row => filtersOf(row, lens))));
  if (lens === 'gates') return [...outcomes, ...[...states].filter(s => !outcomes.some(k => k === s)).sort()];
  if (lens === 'readiness') return [...readings, ...LADDER.filter(r => r !== 'R0')];
  if (lens === 'pipelines') return ['planned', 'unregistered'].filter(s => states.has(s));
  if (coverageKeys.some(key => lens === key)) return [];
  return [...states].sort();
}

function compareValue(p: Project, lens: Dimension, filter?: string) {
  const rows = records(p, lens);
  if (!rows.length) return 'Unmeasured';
  if (filter) {
    const count = rows.filter(row => filtersOf(row, lens).includes(filter)).length;
    if (!count && lens === 'gates' && filter.startsWith('L')) return 'Unmeasured';
    return count;
  }
  if (lens === 'pipelines' || lens === 'steps' || lens === 'entities') {
    const m = measure(p, lens);
    return m.total ? m.produced + ' / ' + m.total : 'Unmeasured';
  }
  if (lens === 'lifecycle') return rows.filter(row => row.state !== 'unknown').length + ' / ' + rows.length;
  return rows.length;
}

export function Compare({ production, inspect, close }: { production: Production; inspect: Inspect; close: () => void }) {
  const projects = [production.pof, production.gtai];
  const comparison = (lens: Dimension, filter?: string) =>
    <tr key={lens + filter} className={filter ? undefined : 'category'}><th scope="row">{filter
      ? <><EntryMark state={filter}/>{LADDER.map(String).includes(filter) && ' reached'}</>
      : <>{dimensions[lens]}{(lens === 'craft' || lens === 'judges') && ' · includes historical records'}</>}</th>
      {projects.map(p => {
        const value = compareValue(p, lens, filter);
        return <td key={p.id}>{value === 'Unmeasured' || value === 0
          ? <span className="compareRow">{value}</span>
          : <button className="compareRow" onClick={() => inspect({ game: p.id, lens, ...(filter ? { filter } : {}) })}>
            {value}<ChevronRight size={16}/>
          </button>}</td>;
      })}</tr>;
  return <Modal title="Compare projects" close={close} className="compareSheet">
    <table className="comparison">
      <thead><tr><th>Measure</th>{projects.map(p => <th key={p.id} scope="col">
        <picture><img src={coverUrl(p)} alt=""/></picture>{p.title}
      </th>)}</tr></thead>
      <tbody>{lenses.map(lens => [comparison(lens), ...breakdown(projects, lens).map(k => comparison(lens, k))])}</tbody>
    </table>
    <Method/>
  </Modal>;
}

function related(row: Evidence, selection: Selection, lens: Dimension): Selection {
  return { game: selection.game, lens, catalog: row.catalog,
    ...(row.entity && lens !== 'steps' ? { entity: row.entity } : {}),
    ...(row.step && lens !== 'entities' ? { step: row.step } : {}) };
}

interface ReaderProps {
  production: Production;
  selection: Selection;
  visible: boolean;
  replace: Inspect;
  inspect: Inspect;
  close: () => void;
  cast: CastData | null;
  character: (game: 'pof' | 'gtai', id: string) => void;
}

function RecordDetail({ row, context }: { row: Evidence; context: ReaderProps }) {
  const { selection, cast, inspect, character } = context;
  const { game, lens } = selection;
  const people = cast?.people.filter(p => p.game === game && p.production?.catalog === row.catalog && p.production.id === row.entity);
  const links: Dimension[] = lens === 'features' ? [] : ['entities', 'steps', 'gates', 'judges', 'craft'];
  const canLaunch = game !== 'unknown' && row.entity && row.facts.Ladder !== 'Outside current ladder' && lens !== 'features';
  return <article className="e-detail">
    <div className="e-top"><div className="eyebrow">{row.catalog}</div><h2>{row.name}</h2>
      <div className="kTags"><EntryMark state={row.state}/>{row.level && <b>{row.level}</b>}</div>
    </div>
    {row.step && row.step !== row.name && <h3>{row.step}</h3>}
    <p>{row.detail}</p>
    <dl className="facts">{Object.entries(row.facts).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <div className="link-list">
      {links.filter(next => next !== lens).map(next =>
        <button key={next} className="link" onClick={() => inspect(related(row, selection, next))}>{dimensions[next]} <ChevronRight size={14}/></button>)}
      {people?.map(p => <Button key={p.id} onClick={() => character(p.game, p.id)}>{p.name} · Cast sheet</Button>)}
      {canLaunch && row.entity && <a className="btn" href={labHref({ view: 'production', tab: 'catalogs', catalogId: row.catalog,
        entityId: row.entity, ...(row.step ? { step: row.step } : {}) }) + '&g=' + game}>Open in Production</a>}
    </div>
    <Method/>
  </article>;
}

export function EvidenceReader(context: ReaderProps) {
  return <Reader key={context.selection.lens} {...context}/>;
}

function Reader(context: ReaderProps) {
  const { production, selection, replace, close } = context;
  const { lens, game, entity, step } = selection;
  const project = production[game];
  const [query, setQuery] = useState('');
  const [catalog, setCatalog] = useState(selection.catalog ?? '');
  const [filter, setFilter] = useState(selection.filter ?? '');
  const [picked, setPicked] = useState(selection.id);
  const rows = records(project, lens);
  const scoped = useMemo(() => rows.filter(row => (!entity || entity === row.entity) && (!step || step === row.step)
    && (!catalog || row.catalog === catalog) && matches([row.name, row.catalog, row.entity, row.step, row.detail].join(' '), query)),
  [catalog, entity, step, query, rows]);
  const counts = useMemo(() => {
    const tally = new Map<string, number>();
    for (const row of scoped) for (const k of filtersOf(row, lens)) tally.set(k, (tally.get(k) ?? 0) + 1);
    return tally;
  }, [scoped, lens]);
  if (!context.visible) return null;
  const result = filter ? scoped.filter(row => filtersOf(row, lens).includes(filter)) : scoped;
  const active = Math.max(0, result.findIndex(r => r.id === picked));
  const row = result[active];
  const pick = (index: number) => setPicked(result[index]?.id);
  const catalogs = Array.from(new Set(rows.map(r => r.catalog))).sort();
  return <Modal title={project.title + ' · Evidence'} className="evidence" close={close}>
    <div className="production">
      <aside className="e-aside">
        {game !== 'unknown' && <div className="landscape" style={{ backgroundImage: 'url(' + coverUrl(project) + ')' }}><strong>{project.title}</strong></div>}
        <nav aria-label="Dimensions">{lenses.filter(d => game !== 'unknown' || ['gates', 'judges', 'craft'].includes(d)).map(d =>
          <button key={d} className={'eNav' + (d === lens ? ' active' : '')} aria-current={d === lens ? 'page' : undefined}
            onClick={() => { if (d !== lens) replace({ game, lens: d }); }}>{dimensions[d]}<span>{records(project, d).length || '—'}</span></button>)}</nav>
      </aside>
      <section className="records">
        <div className="e-controls">
          <h2 className="dimension-title">{dimensions[lens]}</h2>
          <p>{game === 'unknown' ? 'No matching entity in the same catalog. Excluded from both games.' :
            lens === 'readiness' ? 'Unmeasured steps have no artifact. Only reached readings earn a rung.' :
            lens === 'judges' || lens === 'craft' ? 'Recorded results include historical grades. Check the content binding before using a result.' :
            lens === 'steps' ? 'Coverage counts current step labels with output.' : 'Select a record for its source and related evidence.'}</p>
          <div className="chips">{Array.from(new Set(['', ...counts.keys(), filter])).map(k =>
            <button key={k} aria-pressed={k === filter} onClick={() => { setFilter(k); setPicked(undefined); }}>{k ? words(k) : 'All'} <b>{k ? counts.get(k) ?? 0 : scoped.length}</b></button>)}</div>
          <div className="between">
            <label className="find"><Search size={16}/><input aria-label="Filter records" placeholder="Find a record" value={query} onChange={e => setQuery(e.target.value)}/></label>
            <select aria-label="Record group" value={catalog} onChange={e => setCatalog(e.target.value)}>
              <option value="">All groups</option>{catalogs.map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
          {(entity || step) && <button className="link" onClick={() => context.inspect({ game, lens })}>Clear scope · {entity} {step}</button>}
        </div>
        <div className="listHead" role="status">{result.length} records</div>
        <div className="e-list" role="listbox" aria-label="Evidence records" tabIndex={0} aria-activedescendant={row ? 'record-' + active : undefined}
          onKeyDown={e => {
            const action = keyAction('records', e);
            if (!action) return;
            e.preventDefault();
            pick(action === 'first' ? 0 : action === 'last' ? result.length - 1 :
              Math.max(0, Math.min(result.length - 1, active + (action === 'next' ? 1 : -1))));
          }}>
          {row ? <WindowList items={result} height={390} rowHeight={76} active={active} render={(item, i) =>
            <button role="option" tabIndex={-1} aria-selected={active === i} aria-current={active === i} id={'record-' + i}
              className="row e-item" onClick={() => pick(i)}>
              <div><strong>{item.name}</strong><small>{item.catalog} · {item.step && item.name !== item.step ? item.step : item.entity}</small></div>
              <EntryMark state={stateOf(item, lens)}/>
            </button>}/> : <p className="empty">{rows.length ? 'No matching records.' : 'Unmeasured. No records on file.'}</p>}
        </div>
      </section>
      <div className="e-selected" key={row?.id}>{row && <RecordDetail row={row} context={context}/>}</div>
    </div>
  </Modal>;
}

export function Guide({ close }: { close: () => void }) {
  return <Modal title="Studio guide" close={close} className="guide">
    <p>Coverage counts pipelines, current named steps and entities with at least one artifact. Each check has a separate acceptance tier. Select a figure to inspect its evidence.</p>
    <ChartLegend dense items={outcomes.map((state, index) => ({
      color: ['var(--lab-ok)', 'var(--lab-warn)', 'var(--lab-deferred)', 'var(--lab-bad)'][index] ?? 'currentColor',
      label: state, labelNode: <EntryMark state={state}/>, shape: state === 'deferred' ? 'dashed' : 'swatch',
    }))}/>
    <Method/>
    <h3>Cast sheets</h3>
    <p>Focus a portrait to preview it. Open the sheet to read the sources or save a draft. Proposals leave the recorded look and voice decisions intact. Dashed portraits are illustrations.</p>
    <h3>Keyboard</h3>
    <p>Ctrl or ⌘ K and / search both games. Use arrows, Home and End to navigate. Enter opens a selection. Escape closes a layer. In the viewer, use + and − to zoom, 0 to fit, arrows to pan and Page Up or Page Down to change images.</p>
    <p>The project covers are generated illustrations of Vael and Rivet.</p>
  </Modal>;
}
