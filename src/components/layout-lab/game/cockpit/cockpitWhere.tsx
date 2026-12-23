'use client';

/**
 * "Where it stands" — the Cockpit's top strip (`GET /api/games/<id>/where`). Each figure is counted by a server
 * reader; an ABSENT figure is not shown (unknown is never drawn as 0), and the readers' `problems` sit beneath
 * as one quiet line. A figure whose room this game has is a link into that room.
 */
import type { ReactNode } from 'react';
import { InlineErrorRetry } from '@/components/ui/InlineErrorRetry';
import { Noted } from '@/components/ui/Noted';
import { Tooltip } from '@/components/ui/Tooltip';
import type { RoomId } from '@/lib/games/rooms';
import type { WhereItStands } from '@/lib/games/whereTypes';
import { Skeleton } from '@/components/layout-lab/ui/Skeleton';
import type { ApiRead } from './cockpitData';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The strip's figures in reading order, each with the room it opens (absent figures are left out). Exported for tests. */
export function whereFigures(w: WhereItStands): { id: string; text: string; room?: RoomId; title?: string }[] {
  const out: { id: string; text: string; room?: RoomId; title?: string }[] = [];
  if (w.main) out.push({ id: 'main', text: `main ${w.main.sha} · ${w.main.subject}`, title: `main at ${w.main.at}` });
  if (w.lastNight) {
    const n = w.lastNight;
    const open = n.problem ? 'answers can not be read' : n.openCalls === 0 ? 'all calls answered' : `${plural(n.openCalls, 'open call')}`;
    out.push({ id: 'night', text: `Night ${n.night} · ${plural(n.lanes, 'lane')} · ${open}`, room: 'night' });
  }
  if (w.openDecisions !== undefined) out.push({ id: 'decisions', text: plural(w.openDecisions, 'open ask'), room: 'decisions' });
  if (w.artUnjudged !== undefined) out.push({ id: 'art', text: plural(w.artUnjudged, 'unjudged image'), room: 'art' });
  return out;
}

function Figure({ children, room, title, rooms, onOpen, testId }: {
  children: ReactNode; room?: RoomId; title?: string; rooms: readonly RoomId[]; onOpen: (r: RoomId) => void; testId: string;
}) {
  const style = { fontSize: 'var(--lab-fs-sm)', color: 'var(--lab-ink-deep)', overflowWrap: 'anywhere' as const };
  if (!room || !rooms.includes(room)) return <Noted note={title}><span data-testid={testId} style={style}>{children}</span></Noted>;
  return (
    <Tooltip content={title} multiline>
    <button type="button" className="focus-ring" data-testid={testId} onClick={() => onOpen(room)}
      style={{ ...style, background: 'transparent', border: 'none', padding: 0, cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: 3, textDecorationColor: 'var(--lab-line)' }}>
      {children}
    </button>
    </Tooltip>
  );
}

export function CockpitWhere({ read, onRetry, rooms, onOpenRoom }: {
  read: ApiRead<WhereItStands>; onRetry: () => void; rooms: readonly RoomId[]; onOpenRoom: (r: RoomId) => void;
}) {
  if (read.kind === 'loading') {
    return <div aria-busy="true" aria-label="Reading where the game stands" style={{ display: 'flex', gap: 'var(--lab-s4)' }}><Skeleton width={220} /><Skeleton width={160} /><Skeleton width={120} /></div>;
  }
  if (read.kind === 'error') return <InlineErrorRetry dense message={`where it stands is unavailable (${read.message})`} onRetry={onRetry} />;
  const figures = whereFigures(read.data);
  return (
    <div data-testid="cockpit-where" style={{ display: 'grid', gap: 'var(--lab-s1)' }}>
      {figures.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 'var(--lab-s5)', rowGap: 'var(--lab-s1)' }}>
          {figures.map((f) => (
            <Figure key={f.id} testId={`cockpit-where-${f.id}`} room={f.room} title={f.title} rooms={rooms} onOpen={onOpenRoom}>{f.text}</Figure>
          ))}
        </div>
      )}
      {read.data.problems.length > 0 && (
        <span data-testid="cockpit-where-problems" style={{ fontSize: 'var(--lab-fs-xs)', color: 'var(--lab-muted)', overflowWrap: 'anywhere' }}>
          Not counted: {read.data.problems.join(' · ')}
        </span>
      )}
    </div>
  );
}
