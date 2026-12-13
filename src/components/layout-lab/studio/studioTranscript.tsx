'use client';

/**
 * The conversation's transcript: owner lines, the assistant's replies (Markdown), and system lines (stops,
 * breaches, refused ops) drawn as notes with a glyph — not as speech. While a turn runs, its streamed text sits in
 * a live bubble with one chip per tool call (name + started / done / error).
 */
import { MarkdownProse } from '@/components/ui/MarkdownProse';
import { MicroLabel } from '@/components/ui/MicroLabel';
import { StatusDot, type StatusDotState } from '@/components/ui/StatusDot';
import type { LabTheme } from '@/components/layout-lab/theme';
import type { StudioMessage } from '@/lib/studio/studioTypes';
import type { LiveTurn, RefusedNote, ToolChip } from './studioSession';

const TOOL_DOT: Record<ToolChip['status'], StatusDotState> = { started: 'progress', done: 'ok', error: 'fail' };

/** `mcp__pof-mcp__pof_studio_show` -> `pof_studio_show`: the tool's own name, without the transport prefix. */
export function toolLabel(name: string): string {
  return name.split('__').pop() ?? name;
}

function SystemLine({ t, text, testId }: { t: LabTheme; text: string; testId: string }) {
  return (
    <div data-testid={testId} role="note" style={{ display: 'flex', gap: 'var(--lab-s2)', alignItems: 'flex-start', padding: 'var(--lab-s2) var(--lab-s3)',
      border: `1px dashed ${t.line}`, borderRadius: 'var(--lab-r-sm)', fontSize: 'var(--lab-fs-xs)', color: t.muted, fontFamily: 'var(--lab-font-mono)' }}>
      <span aria-hidden>ⓘ</span><span style={{ overflowWrap: 'anywhere' }}>{text}</span>
    </div>
  );
}

function Bubble({ t, m }: { t: LabTheme; m: StudioMessage }) {
  if (m.role === 'system') return <SystemLine t={t} text={m.text} testId="studio-msg-system" />;
  const owner = m.role === 'owner';
  return (
    <div data-testid={owner ? 'studio-msg-owner' : 'studio-msg-assistant'} style={{ justifySelf: owner ? 'end' : 'stretch', maxWidth: owner ? '88%' : '100%', minWidth: 0 }}>
      <MicroLabel tone="muted">{owner ? 'You' : 'Assistant'}</MicroLabel>
      <div style={{ padding: 'var(--lab-s2) var(--lab-s3)', borderRadius: 'var(--lab-r-md, 8px)', fontSize: 'var(--lab-fs-sm)', color: t.text, overflowWrap: 'anywhere',
        background: owner ? t.accentBg : 'transparent', border: owner ? 'none' : `1px solid ${t.line}` }}>
        {owner ? <span style={{ whiteSpace: 'pre-wrap' }}>{m.text}</span> : <MarkdownProse content={m.text} />}
      </div>
    </div>
  );
}

export function StudioTranscript({ t, messages, live, refused, running }: {
  t: LabTheme; messages: StudioMessage[]; live: LiveTurn | null; refused: RefusedNote[]; running: boolean;
}) {
  return (
    <div data-testid="studio-transcript" aria-live="polite" style={{ display: 'grid', gap: 'var(--lab-s3)', alignContent: 'start', minWidth: 0 }}>
      {messages.length === 0 && !live && (
        <p style={{ margin: 0, fontSize: 'var(--lab-fs-sm)', color: t.muted }}>
          Say what you want to design. The assistant works in this thread&apos;s own branch and shows what it means on the board.
        </p>
      )}
      {messages.map((m) => <Bubble key={m.id} t={t} m={m} />)}
      {refused.map((r) => <SystemLine key={r.seq} t={t} testId="studio-refused" text={`Not shown (${r.refusal}): ${r.reason}`} />)}
      {running && live && (
        <div data-testid="studio-live" style={{ display: 'grid', gap: 'var(--lab-s2)', minWidth: 0 }}>
          <MicroLabel tone="muted">Assistant · working</MicroLabel>
          {live.tools.length > 0 && (
            <ul aria-label="Tool calls" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexWrap: 'wrap', gap: 'var(--lab-s1)' }}>
              {live.tools.map((tool, i) => (
                <li key={i} data-testid="studio-tool" data-status={tool.status}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '2px var(--lab-s2)', border: `1px solid ${t.line}`, borderRadius: 999, fontSize: 'var(--lab-fs-xs)', fontFamily: 'var(--lab-font-mono)', color: t.text }}>
                  <StatusDot state={TOOL_DOT[tool.status]} size="sm" label={tool.status} />{toolLabel(tool.name)}<span style={{ color: t.muted }}>{tool.status}</span>
                </li>
              ))}
            </ul>
          )}
          {live.text && (
            <div style={{ padding: 'var(--lab-s2) var(--lab-s3)', border: `1px solid ${t.line}`, borderRadius: 'var(--lab-r-md, 8px)', fontSize: 'var(--lab-fs-sm)', color: t.text, overflowWrap: 'anywhere' }}>
              <MarkdownProse content={live.text} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
