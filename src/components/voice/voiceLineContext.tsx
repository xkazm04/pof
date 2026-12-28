'use client';

/**
 * What a direction is written FOR: the line's class (an authored story line played once in its beat, or
 * a reactive bark fired by its `when` tags) and the beat's scene. Both come from the quest package
 * (registry `game-dialogue-voice-pipeline`: the line has a class, recorded per line).
 */
import { MicroLabel } from '@/components/ui/MicroLabel';
import type { QueueLine } from '@/lib/voice/types';

const CLASS_NOTE = {
  story: 'story line: plays in the flow of its beat',
  bark: 'bark: fires on its when-tags; if a tag recurs in play, judge the take for the repeat hearing too',
} as const;

export function VoiceLineContext({ line, onScene }: { line: Pick<QueueLine, 'lineClass' | 'when' | 'beatId' | 'beatTitle' | 'beatSummary'>; onScene: (() => void) | null }) {
  return (
    <div data-testid="voice-line-context" data-class={line.lineClass} style={{ display: 'grid', gap: 4 }}>
      <MicroLabel mono tone="muted">
        {CLASS_NOTE[line.lineClass]}{line.when.length > 0 ? ` · when: ${line.when.join(', ')}` : ''}
      </MicroLabel>
      {line.beatId && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 9px', alignItems: 'start' }}>
          <details data-testid="voice-line-beat" style={{ minWidth: 0 }}>
            <summary style={{ cursor: 'pointer', fontSize: 15, color: 'var(--ink)' }}>
              Scene: {line.beatTitle ?? line.beatId}
            </summary>
            {line.beatSummary && <p style={{ margin: '4px 0 0', fontSize: 14, color: 'var(--ink)', lineHeight: 1.5 }}>{line.beatSummary}</p>}
          </details>
          {onScene && <button type="button" className="focus-ring" data-testid="voice-hear-scene" onClick={onScene}
            style={{ fontSize: 14, padding: '1px 8px', border: '1px solid var(--line)', borderRadius: 4, background: 'transparent', color: 'var(--ink)', cursor: 'pointer' }}>Hear the scene</button>}
        </div>
      )}
    </div>
  );
}
