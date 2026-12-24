'use client';

/**
 * "Add a story file": the file goes to the import route as it is. Which game it is for is its own `project`, so a file
 * for another game is said before anything is stored.
 */
import { useRef, useState, type ChangeEvent } from 'react';
import { z } from 'zod';
import { tryApiFetch } from '@/lib/api-utils';
import { parseJsonWith } from '@/lib/floor/doorText';
import { floorRoutes } from '@/lib/floor/routes';
import { pageWrite, UNANSWERED } from '@/lib/floor/hallWrites';
import type { StoryFile } from '@/lib/floor/model/storyPlay';
import { invalidateFloor } from '../../data/floorSource';
import { NOT_JSON, readRefusal, type ImportRefusal } from './importRefusal';
import s from '../Story.module.css';

interface Picked { name: string; body: string }
type Step =
  | { kind: 'idle' } | { kind: 'sending'; name: string } | { kind: 'added'; say: string }
  | { kind: 'elsewhere'; file: Picked; project: string; title: string | null }
  | { kind: 'refused'; name: string; why: ImportRefusal; file?: Picked };

const projectOf = (body: unknown): string => {
  const p = body && typeof body === 'object' ? (body as { project?: unknown }).project : undefined;
  return typeof p === 'string' ? p.trim() : '';
};

export function AddStoryFile({ gameId }: { gameId: string }) {
  const [step, setStep] = useState<Step>({ kind: 'idle' });
  const input = useRef<HTMLInputElement>(null);

  const store = async (file: Picked) => {
    setStep({ kind: 'sending', name: file.name });
    const r = await pageWrite<{ status: string; graph: { project: string } }>(gameId, '/api/story/graphs', 'POST', file.body);
    if (!r.ok) {
      const why = r.error === UNANSWERED
        ? { headline: 'No reply came back, so the file may or may not have been added. Read the map again before you add it once more.', reasons: [], retry: false }
        : readRefusal(r.error);
      setStep({ kind: 'refused', name: file.name, why, file });
      return;
    }
    setStep({ kind: 'added', say: r.data?.status === 'unchanged' ? 'This version was already there.' : 'The story file was added.' });
    invalidateFloor(gameId);
  };

  const take = async (picked: File) => {
    setStep({ kind: 'sending', name: picked.name });
    let body: string;
    try { body = await picked.text(); } catch { setStep({ kind: 'refused', name: picked.name, why: { headline: 'The file could not be opened.', reasons: [], retry: false } }); return; }
    const parsed = parseJsonWith(z.unknown(), body);
    if (!parsed.ok) { setStep({ kind: 'refused', name: picked.name, why: NOT_JSON }); return; }
    const file = { name: picked.name, body }, project = projectOf(parsed.data);
    // A file that names no game is refused by the route, which says what else is wrong with it.
    if (!project) { await store(file); return; }
    const where = await tryApiFetch<StoryFile>(floorRoutes.storyFile(gameId, project));
    if (!where.ok) { setStep({ kind: 'refused', name: picked.name, why: { headline: `Poof could not check which game the file is for: ${where.error}`, reasons: [], retry: false } }); return; }
    if (where.data.here) await store(file);
    else setStep({ kind: 'elsewhere', file, project, title: where.data.title });
  };

  const changed = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    // Emptied, so the same file can be picked again after it was corrected.
    e.target.value = '';
    if (picked) void take(picked);
  };

  const sending = step.kind === 'sending';
  return (
    <div data-role="story-add-file">
      <input ref={input} type="file" accept=".json,application/json" hidden aria-label="Story file" onChange={changed} />
      <button type="button" className={s.button} disabled={sending} onClick={() => input.current?.click()}>{sending ? 'Adding\u2026' : 'Add a story file'}</button>
      {step.kind === 'added' && <p role="status">{step.say}</p>}
      {step.kind === 'elsewhere' && (
        <div role="alert">
          <p>
            {'\u201C'}{step.file.name}{'\u201D'} is for {step.title ? `the game \u201C${step.title}\u201D` : `a game called \u201C${step.project}\u201D, which Poof does not have`},
            {' '}not for this one, so it will not be shown here. Nothing has been stored.
          </p>
          <button type="button" className={s.back} onClick={() => void store(step.file)}>Add it anyway</button>
          {' '}
          <button type="button" className={s.back} onClick={() => setStep({ kind: 'idle' })}>Leave it</button>
        </div>
      )}
      {step.kind === 'refused' && (
        <div role="alert">
          <p><b>{step.name} was not added.</b> {step.why.headline}</p>
          {step.why.reasons.length > 0 && <ul>{step.why.reasons.map((x, i) => <li key={i}>{x}</li>)}</ul>}
          {step.why.retry && step.file && <button type="button" className={s.back} onClick={() => void store(step.file as Picked)}>Send it again</button>}
        </div>
      )}
    </div>
  );
}
