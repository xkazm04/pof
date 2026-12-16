'use client';
import { useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Input } from '@/components/layout-lab/ui/Field';
import type { CastData } from '@/lib/games/blueprint/cast';
import { dimensions, lenses, matches, type Production, type Selection } from '@/lib/games/blueprint/production';
import type { BuiltInGameId as GameId } from '@/lib/games/types';
import { keyAction } from './keys';
import { Modal, WindowList } from './widgets';

interface Hit { label: string; caption: string; extra: string; select: () => void }

export function StudioSearch({ production, cast, inspect, character, close }: {
  production: Production | null;
  cast: CastData | null;
  inspect: (target: Selection) => void;
  character: (game: GameId, id: string) => void;
  close: () => void;
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const hits = useMemo(() => {
    const found: Hit[] = [];
    for (const game of ['pof', 'gtai'] as const) {
      const project = production?.[game];
      const name = project?.title ?? game;
      if (project) found.push({ label: name, caption: 'Project', extra: game, select: () => inspect({ game, lens: 'pipelines' }) });
      for (const p of cast?.people ?? []) {
        if (p.game === game) found.push({ label: p.name, caption: name + ' · Cast sheet', extra: [p.id, p.alias, p.kind, p.role].join(' '),
          select: () => character(game, p.id) });
      }
      if (!project || !query) continue;
      for (const lens of lenses) {
        found.push({ label: dimensions[lens], caption: name + ' · Production', extra: lens, select: () => inspect({ game, lens }) });
        if (lens !== 'entities' && lens !== 'steps' && lens !== 'pipelines') continue;
        for (const row of project[lens]) found.push({
          label: row.name, caption: name + ' · ' + row.catalog + ' · ' + dimensions[lens],
          extra: row.id, select: () => inspect({ game, lens, id: row.id }),
        });
      }
    }
    const term = query.trim().toLowerCase();
    return term ? found.filter(hit => matches(hit.label + ' ' + hit.caption + ' ' + hit.extra, term))
      .sort((a, b) => Number(b.label.toLowerCase().startsWith(term)) - Number(a.label.toLowerCase().startsWith(term))) : found;
  }, [cast, production, inspect, character, query]);
  return <Modal title="Search studio" className="jump" close={close} onKeyDown={event => {
    const action = keyAction('search', event);
    if (!action || !hits.length || !(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    if (action === 'open') hits[active]?.select();
    else setActive((active + (action === 'next' ? 1 : -1) + hits.length) % hits.length);
  }}>
    <Input autoFocus role="combobox" aria-expanded={true} aria-controls="studio-results" aria-label="Search games and records"
      aria-activedescendant={hits[active] ? 'jump-' + active : undefined} autoComplete="off"
      placeholder="Project, character, pipeline, entity or step" value={query} onChange={event => { setQuery(event.target.value); setActive(0); }}/>
    <div role="listbox" id="studio-results" aria-label="Results">
      <WindowList items={hits} height={390} rowHeight={64} active={active} render={(hit, i) =>
        <button id={'jump-' + i} className="row" role="option" aria-selected={active === i} tabIndex={-1} onClick={hit.select}>
          <div><strong>{hit.label}</strong><small>{hit.caption}</small></div><ChevronRight size={16}/>
        </button>}/>
    </div>
    <small role="status">{hits.length ? hits.length + ' results' : 'No matches. Try a different name or alias.'}</small>
  </Modal>;
}
