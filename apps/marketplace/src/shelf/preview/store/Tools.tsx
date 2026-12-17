'use client';
// The store's sticky filter bar and its extra row (prototype store.js `toolsBar`, `select`, `gateButton`).
import type { ChangeEvent } from 'react';
import { Icon } from '../../icons';
import { AI_CHOICES, extraCount, LENGTH_CHOICES, type Choices, type FilterKey, type Filters } from './filters';

export function Select({ name, label, choices, value, onChange }: { name: FilterKey; label: string; choices: Choices; value: string; onChange: (e: ChangeEvent<HTMLSelectElement>) => void }) {
  return (
    <label className={`select${value ? ' has' : ''}`}>
      <select aria-label={label} data-filter={name} value={value} onChange={onChange}>
        <option value="">{label}</option>
        {choices.map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </select>
      <Icon name="down" size={15} />
    </label>
  );
}

export interface ToolsProps {
  readonly filters: Filters;
  readonly adult: boolean;
  readonly genres: Choices;
  readonly tags: Choices;
  readonly stuck: boolean;
  readonly onQuery: (q: string) => void;
  readonly onFramework: (type: '' | 'decision-story' | 'web-action', button: HTMLElement) => void;
  readonly onSelect: (e: ChangeEvent<HTMLSelectElement>) => void;
  readonly onMore: () => void;
  readonly onGate: () => void;
}

export function Tools({ filters: f, adult, genres, tags, stuck, onQuery, onFramework, onSelect, onMore, onGate }: ToolsProps) {
  const more = extraCount(f);
  const v = (k: FilterKey) => String(f[k] ?? '');
  return (
    <div id="tools" className={stuck ? 'stuck' : undefined}>
      <div className="tools">
        <label className="search">
          <Icon name="search" size={20} />
          <input type="search" aria-label="Search titles, makers and moods" placeholder="Search titles, makers, moods" value={f.query ?? ''} data-filter="query" onChange={(e) => onQuery(e.target.value)} />
          <kbd>/</kbd>
        </label>
        <div className="seg" role="group" aria-label="Framework">
          {(
            [
              ['', 'All'],
              ['decision-story', 'Story'],
              ['web-action', 'Action'],
            ] as const
          ).map(([val, t]) => (
            <button key={t} type="button" aria-pressed={(f.type ?? '') === val} onClick={(e) => onFramework(val, e.currentTarget)}>
              {t}
            </button>
          ))}
        </div>
        <Select name="genre" label="Genre" choices={genres} value={v('genre')} onChange={onSelect} />
        <Select name="time" label="Length" choices={LENGTH_CHOICES} value={v('time')} onChange={onSelect} />
        <Select name="ai" label="AI in play" choices={AI_CHOICES} value={v('ai')} onChange={onSelect} />
        <Select
          name="audience"
          label="Audience"
          choices={[
            ['everyone', 'Everyone'],
            ['teen', 'Teen'],
            ['mature', 'Mature'],
            ['adult', adult ? 'Adult 18+' : 'Adult 18+ (locked)'],
          ]}
          value={v('audience')}
          onChange={onSelect}
        />
        <button type="button" className="more-btn" aria-expanded={!!f.open} onClick={onMore}>
          <Icon name="tune" size={16} />
          More{more ? ` (${more})` : ''}
        </button>
        <button type="button" className="adult-btn" aria-label={`${adult ? 'Hide' : 'Unlock'} adult games`} onClick={onGate}>
          <Icon name={adult ? 'check' : 'lock'} size={16} />
          {adult ? 'Hide 18+' : '18+'}
        </button>
      </div>
      <div className="tools extra-filters" hidden={!f.open}>
        <Select
          name="access"
          label="Free or paid"
          choices={[
            ['Free', 'Free'],
            ['Paid', 'Paid'],
          ]}
          value={v('access')}
          onChange={onSelect}
        />
        <Select
          name="fallback"
          label="Without a model"
          choices={[
            ['authored', 'Plays without a model'],
            ['required', 'Needs a model'],
          ]}
          value={v('fallback')}
          onChange={onSelect}
        />
        <Select name="safe" label="Content" choices={[['clean', 'No flagged content']]} value={v('safe')} onChange={onSelect} />
        <Select
          name="work"
          label="Source"
          choices={[
            ['original', 'Original'],
            ['fan', 'Fan work'],
          ]}
          value={v('work')}
          onChange={onSelect}
        />
        <Select name="tag" label="Mood or hook" choices={tags} value={v('tag')} onChange={onSelect} />
      </div>
    </div>
  );
}
