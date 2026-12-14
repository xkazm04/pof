'use client';
import type { ReactNode } from 'react';
import { ArrowRight, ArrowUpRight, Box, ChevronRight, Columns2, Layers, ListTree } from 'lucide-react';
import { Panel } from '@/components/layout-lab/ui/Panel';
import { Button } from '@/components/layout-lab/ui/Button';
import type { CastData } from '@/lib/games/blueprint/cast';
import { coverageKeys, dimensions, measure, outcomes, readings, type Production, type Project, type Selection } from '@/lib/games/blueprint/production';
import { Placeholder, Portrait } from './CastParts';
import { Mark, words } from './marks';
import { WindowList } from './widgets';

const metricIcons = { pipelines: ListTree, steps: Layers, entities: Box };
type Inspect = (target: Selection) => void;

function Coverage({ project, inspect }: { project: Project; inspect: Inspect }) {
  const planned = project.pipelines.filter(row => row.state === 'planned').length;
  return <section className="output">
    <div className="lineTitle"><h3 data-role="section">Output coverage</h3>
      <span>{planned > 0 && <><button className="link" onClick={() => inspect({ game: project.id, lens: 'pipelines', filter: 'planned' })}>{planned} planned</button> · </>}
        {project.target ? `${project.target.count} of ${project.target.expected} declared entities` : 'No entity target declared'}</span>
    </div>
    <div className="metrics">{coverageKeys.map(lens => {
      const { total, produced } = measure(project, lens);
      const Icon = metricIcons[lens];
      return <button key={lens} className="metric" data-role="coverage" onClick={() => inspect({ game: project.id, lens })}>
        <span className="unit" data-role="label"><Icon className="icon" size={18}/>{dimensions[lens]}</span>
        <span className="big" data-role="figure">{total ? <>{produced} <em>/ {total}</em></> : '—'}</span>
        {total ? <span className="meter" data-role="meter" aria-hidden><i style={{ width: produced * 100 / total + '%' }}/></span> : 'Unmeasured'}
      </button>;
    })}</div>
  </section>;
}

function Summary({ project, lens, inspect }: { project: Project; lens: 'gates' | 'readiness'; inspect: Inspect }) {
  const checks = lens === 'gates';
  const items = checks ? project.gates : project.steps;
  const counts = (checks ? outcomes : readings).map(state => ({ state, count: items.filter(r => r.state === state).length }));
  return <section className={checks ? 'acceptance' : 'readyline'}>
    <button className="lineTitle" onClick={() => inspect({ game: project.id, lens })}>
      <h3>{dimensions[lens]} {checks ? <span className="total">{items.length}</span> : <small>Derived</small>}</h3>
      <ChevronRight className="icon" size={17}/>
    </button>
    {checks && <div className="band" data-role="segmented" aria-hidden>
      {counts.filter(c => c.count).map(({ state, count }) => <i key={state} className={state} style={{ flex: count }}/>)}
    </div>}
    {items.length ? <div className="readings" data-role={checks ? 'checks' : 'readiness'}>
      {counts.map(({ state, count }) => <button key={state} disabled={!count} className={count ? state : 'zero'}
        onClick={() => inspect({ game: project.id, lens, filter: state })}>
        <span data-role={state === 'pass' ? 'mark' : undefined}><Mark state={state}/></span>
        <b>{count}</b> {words(state)}
      </button>)}
    </div> : <p>Unmeasured</p>}
  </section>;
}

function Cover({ project, inspect }: { project: Project; inspect: Inspect }) {
  const pillars = project.id === 'pof';
  return <div className="hero">
    <picture><img className="keyart" alt="" src={coverUrl(project)} fetchPriority="high"/></picture>
    <div className="motes" aria-hidden>{Array.from({ length: 18 }, (_, i) =>
      <i key={i} style={{ left: (i * 47 % 97) + '%', bottom: (i * 13 % 57) + '%',
        animationDelay: -1.6 * i + 's', animationDuration: 7 + i % 6 + 's' }}/>)}</div>
    <button className="herolink" aria-label={'Inspect ' + project.title} onClick={() => inspect({ game: project.id, lens: 'pipelines' })}>
      <span aria-hidden className="wordmark">{pillars
        ? <span className="pillars" data-role="cover-title">Pillars<small><i>of</i> Fortune</small></span>
        : <span className="uprising">GTAI<small>Uprising</small></span>}</span>
      <span className="genre">{pillars ? 'Action RPG' : 'Crime sandbox'}<i/>{project.engine}</span>
      <span className="go">Inspect project <ArrowUpRight size={17}/></span>
    </button>
  </div>;
}

export const coverUrl = (project: Project) => '/blueprint/' + project.id + '.webp';

function CastLink({ project, cast, open }: { project: Project; cast: CastData; open: () => void }) {
  const people = cast.people.filter(p => p.game === project.id);
  if (!people.length) return <p>No cast on file</p>;
  const count = people.filter(p => !p.extra).length;
  const portraits = people.filter(p => p.portrait).slice(0, 4);
  return <button className="castRail" data-role="cast-link" onClick={open}>
    <span className="faces">{portraits.length
      ? portraits.map(p => p.portrait && <Portrait key={p.id} image={p.portrait}/>)
      : <span className="portrait"><Placeholder seed/></span>}</span>
    <strong>Cast sheets</strong>
    <span className="sub">{project.id === 'pof' ? `${count} characters · ${people.length - count} exemplar` :
      `${count} registered · ${people.length - count} supplemental`}</span><ArrowRight className="icon" size={20}/>
  </button>;
}

function Manifest({ project, inspect }: { project: Project; inspect: Inspect }) {
  return <div className="manifest" data-testid="game-home-pipelines">
    <div className="between"><h2>Manifest</h2><button className="link" onClick={() => inspect({ game: project.id, lens: 'pipelines' })}>
      All {project.pipelines.length} pipelines <ChevronRight size={16}/></button></div>
    <div className="manifest-row manifest-head"><span>Pipeline</span><span>Coverage</span><span>Readiness</span></div>
    {!project.pipelines.length && <p>No pipelines in {project.title}’s manifest yet.</p>}
    <WindowList items={project.pipelines} height={260} rowHeight={64} render={row =>
      <button className="manifest-row" onClick={() => inspect({ game: project.id, lens: 'pipelines', id: row.id })}>
        <span>{row.name}</span><span>{row.facts.Coverage}</span>
        <span className="entry-mark"><Mark state={row.facts.Readiness?.startsWith('R') ? 'reached' : 'unmeasured'}/>{row.facts.Readiness}</span>
      </button>}/>
  </div>;
}

interface OverviewProps {
  project: Project;
  unknown: Production['unknown'];
  cast: CastData | null;
  inspect: Inspect;
  compare: () => void;
  open: () => void;
  tools: ReactNode;
  operations: ReactNode;
}

export function Overview({ project, unknown, cast, inspect, compare, open, tools, operations }: OverviewProps) {
  return <section data-testid="game-home" aria-label={project.title + ' overview'}>
    <div className="projects">
      <Panel className={'project ' + project.id} data-role="project" aria-label={project.title}>
        <Cover project={project} inspect={inspect}/>
        <div className="console">
          <Coverage project={project} inspect={inspect}/>
          <Summary project={project} lens="gates" inspect={inspect}/>
          <Summary project={project} lens="readiness" inspect={inspect}/>
          {cast && <CastLink project={project} cast={cast} open={open}/>}
        </div>
      </Panel>
      <div className="operations">
        <div className="workbench">
          <div className="overview-tools">{tools}
            <Button onClick={compare} ariaLabel="Compare projects" variant="accent"><Columns2 size={16}/>Compare</Button>
          </div>
          <Manifest project={project} inspect={inspect}/>
        </div>
        {operations}
      </div>
    </div>
    <div className="bottom-note">Cover · Generated illustration
      <button className="link" onClick={() => inspect({ game: 'unknown', lens: 'gates' })}>
        {unknown.gates.length} artifacts · Game unknown <ChevronRight size={16}/>
      </button>
    </div>
  </section>;
}
