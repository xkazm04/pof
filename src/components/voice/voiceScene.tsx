'use client';

/**
 * A scene of a quest heard as the player will hear it: its story lines in play order, each with the take that would be
 * in the game (approved), else the newest one that waits for a verdict. A line with nothing to hear stays in the list
 * with its reason. Barks fire on their own tags, so they stand apart and play alone. Nothing is judged here: "Open"
 * goes to the line, where a take heard here counts as heard.
 */
import { useEffect, useRef } from 'react';
import { MicroLabel } from '@/components/ui/MicroLabel';
import { StatusTag } from '@/components/ui/StatusTag';
import { RoomButton } from '@/components/workroom/controls';
import type { QueueEntry, VoiceRow } from '@/lib/voice/types';
import { useClipRun } from './clipRun';
import { useVoiceApi } from './voiceApi';
import { wasHeard } from './voiceAudio';
import type { LineKey } from './voiceRoomData';

export interface SceneLine { entry: QueueEntry; takeId: string | null; approved: boolean; why: string | null }
export interface Scene { key: string; title: string; story: SceneLine[]; barks: SceneLine[] }

export const sceneKey = (e: Pick<QueueEntry, 'questId' | 'beatId'>): string => `${e.questId}/${e.beatId}`;

/** The scene the line at `at` is in; null when no beat of the quest lists that line. */
export function sceneOf(queue: readonly QueueEntry[], voices: readonly VoiceRow[], at: LineKey | null): Scene | null {
  const line = at && queue.find((e) => e.questId === at.questId && e.lineId === at.lineId);
  if (!line?.beatId) return null;
  const cast = new Set(voices.filter((v) => v.status === 'cast').map((v) => v.characterId));
  const lines = queue.filter((e) => sceneKey(e) === sceneKey(line)).map((entry): SceneLine => {
    const takeId = entry.approvedTakeId ?? entry.waitingTakeId;
    const why = takeId ? null : !cast.has(entry.speaker) ? `${entry.speaker} has no cast voice` : entry.state === 'all-rejected' ? 'every take was rejected' : 'no current take';
    return { entry, takeId, approved: entry.approvedTakeId !== null, why };
  });
  return { key: sceneKey(line), title: line.beatTitle ?? line.beatId, story: lines.filter((l) => l.entry.lineClass === 'story'), barks: lines.filter((l) => l.entry.lineClass === 'bark') };
}

/** `press`: counts the presses of "Hear the scene"; each one plays it from the start. */
export function VoiceScene({ scene, press, sel, onHeard, onOpen, onClose }: {
  scene: Scene; press: number; sel: LineKey | null; onHeard: (takeId: string) => void; onOpen: (k: LineKey) => void; onClose: () => void;
}) {
  const { takeAudio } = useVoiceApi();
  const { state, start, stop } = useClipRun();
  const sounds = useRef(new Map<string, HTMLAudioElement>());
  const play = (lines: readonly SceneLine[]) => start(lines.flatMap((l) => {
    const el = sounds.current.get(l.entry.lineId);
    return el ? [{ name: l.entry.lineId, el }] : [];
  }));
  const fromTheStart = useRef(() => {});
  useEffect(() => { fromTheStart.current = () => play(scene.story); });
  useEffect(() => { fromTheStart.current(); }, [press]);

  const audible = scene.story.filter((l) => l.takeId).length;
  const playing = state.kind === 'playing' ? state.name : null;
  const row = (l: SceneLine, from: SceneLine[] | null) => {
    const { lineId, questId, speaker, text } = l.entry;
    const open = sel?.questId === questId && sel.lineId === lineId;
    return (
      <li key={lineId} data-testid="voice-scene-line" data-line={lineId} aria-current={open ? 'true' : undefined}
        style={{ listStyle: 'none', display: 'flex', flexWrap: 'wrap', gap: 9, alignItems: 'center', padding: '4px 6px', borderRadius: 4, border: `1px solid ${playing === lineId ? 'var(--accent)' : 'transparent'}`, background: playing === lineId ? 'var(--tint)' : undefined }}>
        <div style={{ flex: '1 1 260px', minWidth: 0, display: 'grid', gap: 2 }}>
          <span style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <MicroLabel mono tone="muted">{speaker}</MicroLabel>
            {l.takeId ? <StatusTag level={l.approved ? 'ok' : 'warn'} word={l.approved ? 'approved' : 'waits for your verdict'} /> : <StatusTag level={l.entry.state === 'all-rejected' ? 'bad' : 'warn'} word={`not heard: ${l.why}`} />}
            {l.entry.when.length > 0 && <MicroLabel mono tone="muted">fires on {l.entry.when.join(', ')}</MicroLabel>}
          </span>
          <span style={{ fontSize: 15, fontWeight: open ? 700 : 400, overflowWrap: 'anywhere' }}>{text}</span>
        </div>
        {l.takeId && (
          <audio key={l.takeId} ref={(el) => { if (el) sounds.current.set(lineId, el); else sounds.current.delete(lineId); }} preload="none" src={takeAudio(l.takeId, true)} aria-label={lineId}
            onEnded={(e) => { if (l.takeId && wasHeard(e.currentTarget)) onHeard(l.takeId); }} />
        )}
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
        {l.takeId && <RoomButton quiet ariaLabel={from ? `Play the scene from ${lineId}` : `Play ${lineId}`} onClick={() => play(from ?? [l])}>{from ? 'From here' : 'Play'}</RoomButton>}
        {!open && <RoomButton quiet ariaLabel={`Open ${lineId}`} onClick={() => onOpen({ questId, lineId })}>Open</RoomButton>}
        </span>
      </li>
    );
  };
  return (
    <section data-testid="voice-scene" aria-label={`Scene: ${scene.title}`} style={{ display: 'grid', gap: 6, padding: 9, border: '1px solid var(--line)', borderRadius: 6, background: 'var(--surface)' }}>
      <div style={{ display: 'flex', gap: 9, alignItems: 'center', flexWrap: 'wrap' }}>
        <strong style={{ fontFamily: 'var(--font-label)' }}>Scene: {scene.title}</strong>
        <span style={{ fontSize: 14, color: 'var(--ink-3)' }}>
          {scene.story.length === 0 ? 'Only barks here: none plays in order.' : `${audible} of ${scene.story.length} story lines can be heard, in play order. The game sets its own pauses between them.`}
        </span>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
          {audible > 0 && <RoomButton quiet testId="voice-scene-play" onClick={() => (playing ? stop() : play(scene.story))}>{playing ? 'Stop' : 'Play again'}</RoomButton>}
          <RoomButton quiet testId="voice-scene-close" onClick={onClose}>Close the scene</RoomButton>
        </span>
      </div>
      <span role="status" data-testid="voice-scene-now" style={{ fontSize: 14, color: 'var(--ink-3)' }}>
        {state.kind === 'playing' ? `Playing ${state.name}${state.of > 1 ? ` (${state.n} of ${state.of})` : ''}` : state.kind === 'failed' ? `Stopped: ${state.name} could not be played as the game plays it.` : ''}
      </span>
      <ol style={{ margin: 0, padding: 0, display: 'grid', gap: 2 }}>{scene.story.map((l, i) => row(l, scene.story.slice(i)))}</ol>
      {scene.barks.length > 0 && scene.story.length > 0 && <MicroLabel mono uppercase tone="muted">Barks: fire in play, not in this order</MicroLabel>}
      {scene.barks.length > 0 && <ul style={{ margin: 0, padding: 0, display: 'grid', gap: 2 }}>{scene.barks.map((l) => row(l, null))}</ul>}
    </section>
  );
}
