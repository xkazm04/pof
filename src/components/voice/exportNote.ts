'use client';

/**
 * What the owner reads after Export, and the one running export of each quest. The note of a quest stays until the
 * next export of that quest; lines are named under the plain reason they were not written.
 */
import { useCallback, useRef, useState } from 'react';
import type { SkipCode } from '@/lib/voice/exportQuest';
import { useVoiceApi } from './voiceApi';

interface ReportRead {
  written: ReadonlyArray<{ lineId: string; onLevel: boolean | null }>;
  skipped: ReadonlyArray<{ lineId: string; code?: SkipCode }>;
  stale: ReadonlyArray<{ lineId: string }>;
  mastering: { lufs: number; truePeakDb: number; source: string; refused?: string[] };
}

const WHY: Record<SkipCode, string> = {
  'no-approval': 'skipped, no approved take',
  'stale-approval': 'skipped, the approval is out of date',
  'not-in-game': 'not written, the game\'s quest file has no such line yet',
  'write-failed': 'not written, the game holds the file or it can not be written',
  'convert-failed': 'not written, the take could not be converted',
};

/** A long list is cut and says how many more there are. */
const NAMES_SHOWN = 8;
const naming = (ids: string[]) => (ids.length > NAMES_SHOWN ? `${ids.slice(0, NAMES_SHOWN).join(', ')} and ${ids.length - NAMES_SHOWN} more` : ids.join(', '));

/** Counts and names by reason, the level the files were mastered to, any off-level or stale line. */
export function exportNoteText(r: ReportRead): string {
  const off = r.written.filter((w) => w.onLevel === false).map((w) => w.lineId);
  const groups = new Map<string, string[]>();
  for (const s of r.skipped) {
    const why = (s.code && WHY[s.code]) || 'skipped';
    groups.set(why, [...(groups.get(why) ?? []), s.lineId]);
  }
  return [
    `${r.written.length} written`,
    ...[...groups].map(([why, ids]) => `${ids.length} ${why}: ${naming(ids)}`),
    r.written.length ? `mastered to ${r.mastering.lufs} LUFS / ${r.mastering.truePeakDb} dBTP (${r.mastering.source})` : '',
    off.length ? `off level after mastering, listen: ${naming(off)}` : '',
    r.mastering.refused?.length ? `voice treatment refused (exported untreated): ${r.mastering.refused.join('; ')}` : '',
    r.stale.length ? `the game still plays ${r.stale.length} no longer proven: ${naming(r.stale.map((s) => s.lineId))}` : '',
  ].filter(Boolean).join(' · ');
}

export interface ExportNote { text: string; busy: boolean }

export function useExport() {
  const api = useVoiceApi();
  const [notes, setNotes] = useState<Record<string, ExportNote>>({});
  const running = useRef(new Set<string>());
  const run = useCallback(async (questId: string) => {
    if (running.current.has(questId)) return;
    running.current.add(questId);
    setNotes((n) => ({ ...n, [questId]: { text: 'Exporting…', busy: true } }));
    const r = await api.post<ReportRead>('/export', { questId });
    running.current.delete(questId);
    setNotes((n) => ({ ...n, [questId]: { text: r.ok ? exportNoteText(r.data) : `Export failed: ${r.error}`, busy: false } }));
  }, [api]);
  return { notes, run };
}
