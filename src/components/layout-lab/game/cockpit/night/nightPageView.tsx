'use client';

/**
 * One night's page: title + lede, how to play, the lane roster with the selected lane, and the ONE submit for
 * the whole night (only new or changed answers). A submit that changes an already-recorded choice goes through
 * `ConfirmDialog`, which names each change; anything else posts on the click. The POST carries the human-gate
 * token (`x-voice-gate`); without one, Submit is disabled and says why. A refusal (403) shows its message inline
 * (direct path) or in the dialog (confirm path).
 */
import { useMemo, useState } from 'react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { InlineErrorRetry } from '@/components/ui/InlineErrorRetry';
import { Button } from '@/components/layout-lab/ui/Button';
import type { LabTheme } from '@/components/layout-lab/theme';
import { NIGHT_CHOICE_LABEL, type NightChoice, type NightPage } from '@/lib/games/nights/nightTypes';
import { postNightVerdicts, type GateState } from '../cockpitData';
import { CockpitGateNote } from '../cockpitGateNote';
import { CockpitRoster, type RosterItem } from '../cockpitRoster';
import { NightHowToPlay } from './nightHowToPlay';
import { NightCalls, NightLaneDetail } from './nightLaneDetail';
import { SHARED_ID, allCalls, answered, initialDraft, noteOnly, overwrites, recordedOf, setNote, submitBody, toggleChoice, type NightAnswer } from './nightDraft';
import { useCockpitDraft } from '../cockpitDraft';

const NO_ANSWER: NightAnswer = { note: '' };

export function NightPageView({ t, gameId, page, gate, onSubmitted, initialLane }: {
  t: LabTheme; gameId: string; page: NightPage; gate: GateState; onSubmitted: () => void; initialLane?: string;
}) {
  const saved = useMemo(() => initialDraft(page), [page]);
  const { draft, setDraft, sent } = useCockpitDraft<NightAnswer>(`pof:night-draft:${gameId}:${page.night}`, saved, NO_ANSWER);
  const unanswered = noteOnly(page, draft);
  const [selected, setSelected] = useState<string | null>(
    (initialLane && page.lanes.some((l) => l.id === initialLane) ? initialLane : null)
      ?? page.lanes[0]?.id ?? (page.sharedCalls.length ? SHARED_ID : null));
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recorded = useMemo(() => recordedOf(page), [page]);
  const body = useMemo(() => submitBody(page, draft), [page, draft]);
  const changes = useMemo(() => overwrites(page, body), [page, body]);
  const total = allCalls(page).length;

  const items: RosterItem[] = [
    ...page.lanes.map((l) => ({ id: l.id, title: l.name, line: l.verdict, meta: l.calls.length ? `${answered(l.calls, draft)}/${l.calls.length} answered` : undefined })),
    ...(page.sharedCalls.length ? [{ id: SHARED_ID, title: 'Shared calls', line: 'Calls that span lanes', meta: `${answered(page.sharedCalls, draft)}/${page.sharedCalls.length} answered` }] : []),
  ];
  const lane = page.lanes.find((l) => l.id === selected);
  const calls = selected === SHARED_ID ? page.sharedCalls : lane?.calls ?? [];
  const choose = (key: string, c: NightChoice) => setDraft((d) => toggleChoice(d, key, c, recorded));
  const note = (key: string, n: string) => setDraft((d) => setNote(d, key, n));

  // The operation ConfirmDialog holds (it stays open with the reason on a failure); the direct path reports inline.
  const send = async () => {
    if (!gate.token) throw new Error(gate.error ?? 'the page gate is not open yet');
    const r = await postNightVerdicts(gameId, page.night, body, gate.token);
    if (!r.ok) throw new Error(r.error);
    sent(body.calls.map((c) => c.key));
    onSubmitted();
  };
  const submit = () => {
    if (body.calls.length === 0 || !gate.token) return;
    if (changes.length > 0) { setConfirming(true); return; }
    setBusy(true); setError(null);
    send().catch((e: unknown) => setError(e instanceof Error ? e.message : 'the submit failed')).finally(() => setBusy(false));
  };

  const calledFor = <NightCalls calls={calls} draft={draft} recorded={recorded} onChoose={choose} onNote={note} />;
  return (
    <div style={{ display: 'grid', gap: 'var(--lab-s4)', minWidth: 0 }}>
      {(page.title || page.lede) && (
        <header style={{ display: 'grid', gap: 'var(--lab-s1)' }}>
          {page.title && <h3 style={{ margin: 0, fontSize: 'var(--lab-fs-lg)', color: 'var(--lab-ink-deep)' }}>{page.title}</h3>}
          {page.lede && <p style={{ margin: 0, fontSize: 'var(--lab-fs-sm)', color: 'var(--lab-text)', maxWidth: 760 }}>{page.lede}</p>}
        </header>
      )}
      {page.problems.length > 0 && (
        <span data-testid="night-problems" style={{ fontSize: 'var(--lab-fs-xs)', color: 'var(--lab-warn)' }}>Not read: {page.problems.join(' · ')}</span>
      )}
      <NightHowToPlay lines={page.howToPlay} />
      <div data-testid="night-submit-bar" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--lab-s3)', padding: 'var(--lab-s2) 0', borderBottom: '1px solid var(--lab-line)' }}>
        <span style={{ fontSize: 'var(--lab-fs-sm)', color: 'var(--lab-ink-deep)' }}>{answered(allCalls(page), draft)} of {total} calls answered</span>
        <span style={{ fontSize: 'var(--lab-fs-xs)', color: 'var(--lab-muted)' }}>
          {body.calls.length === 0 ? 'nothing new to send' : `${body.calls.length} new or changed`}
          {unanswered > 0 ? ` · ${unanswered} ${unanswered === 1 ? 'note' : 'notes'} without an answer (not sent)` : ''}
        </span>
        <CockpitGateNote gate={gate} />
        <Button variant="accent" disabled={body.calls.length === 0 || busy || !gate.token} onClick={submit} data-testid="night-submit" style={{ marginLeft: 'auto' }}>
          {busy ? 'Sending…' : 'Submit the night'}
        </Button>
      </div>
      {error && <InlineErrorRetry message={`verdicts not saved (${error})`} onRetry={submit} onDismiss={() => setError(null)} />}
      {items.length === 0
        ? <p style={{ margin: 0, fontSize: 'var(--lab-fs-sm)', color: 'var(--lab-muted)' }}>This page lists no lanes and no calls.</p>
        : (
          <CockpitRoster label="Lanes" testId="night-roster" items={items} selected={selected} onSelect={setSelected}>
            {lane ? <NightLaneDetail t={t} lane={lane}>{calledFor}</NightLaneDetail> : calledFor}
          </CockpitRoster>
        )}
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={send}
        title="Change recorded answers?"
        destructive={false}
        confirmLabel={`Send ${body.calls.length} ${body.calls.length === 1 ? 'answer' : 'answers'}`}
        busyLabel="Sending…"
        description={(
          <span style={{ display: 'grid', gap: 'var(--lab-s1)' }}>
            <span>This submit changes {changes.length === 1 ? 'an answer' : `${changes.length} answers`} you already recorded:</span>
            {changes.map((c) => (
              <span key={c.verdict.key} data-testid="night-overwrite">
                {c.verdict.question} — {NIGHT_CHOICE_LABEL[c.was]} → {NIGHT_CHOICE_LABEL[c.verdict.choice]}
              </span>
            ))}
          </span>
        )}
      />
    </div>
  );
}
