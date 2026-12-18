'use client';

/**
 * The bottom of the stage: what the next round should try (served by a council preset, or by my agent when no preset
 * is chosen), and an override, "my own answer". These go out with the exploration's one Submit.
 */
import type { OutputKind, CouncilPreset } from '@/lib/council/types';
import type { Draft } from './draft';

const KINDS: OutputKind[] = ['text', 'image', 'spike'];

interface DirectionBarProps {
  draft: Draft;
  presets: CouncilPreset[];
  /** Picking is closed: no new round and no override. */
  locked: boolean;
  onDraft: (d: Draft) => void;
}

export function DirectionBar({ draft, presets, locked, onDraft }: DirectionBarProps) {
  return (
    <fieldset className="dc-direction-bar" disabled={locked} aria-label="Next round or my own answer">
      <label className="dc-field dc-grow">
        <span>What should the next round try</span>
        <textarea rows={2} value={draft.direction} maxLength={4000} onChange={(e) => onDraft({ ...draft, direction: e.target.value })} />
      </label>
      <div className="dc-field-row">
        <label className="dc-field">
          <span>Who makes it</span>
          <select value={draft.preset} onChange={(e) => onDraft({ ...draft, preset: e.target.value })}>
            <option value="">Ask my agent</option>
            {presets.map((p) => <option key={p.id} value={p.id}>Council: {p.label}</option>)}
          </select>
        </label>
        <label className="dc-field">
          <span>Kind</span>
          <select value={draft.kind} disabled={!draft.preset} onChange={(e) => onDraft({ ...draft, kind: e.target.value as OutputKind })}>
            {KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        </label>
      </div>
      <label className="dc-field dc-grow">
        <span>Override: my own answer</span>
        <textarea rows={2} value={draft.override} maxLength={4000} onChange={(e) => onDraft({ ...draft, override: e.target.value })} />
      </label>
    </fieldset>
  );
}
