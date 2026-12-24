'use client';

/**
 * The first step on an empty `/story`: pick a story file and send it to the import route, which validates and stores it.
 * PoF is a reader of `pof.storygraph/1`, so the file itself is never changed. A refusal says what is wrong in the file.
 */
import { useEffect, useRef, useState } from 'react';
import { GitBranch, Upload } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { InlineErrorRetry } from '@/components/ui/InlineErrorRetry';
import { NOT_JSON, readRefusal, type ImportRefusal } from '@/components/floor/story/file/importRefusal';
import { tryApiFetch } from '@/lib/api-utils';
import { OPACITY_8, OPACITY_15, STATUS_ERROR } from '@/lib/chart-colors';

type Step = { kind: 'idle' } | { kind: 'sending'; file: File } | { kind: 'refused'; file: File; why: ImportRefusal };

async function send(file: File): Promise<ImportRefusal | null> {
  let body: string;
  try {
    body = await file.text();
  } catch {
    return { headline: 'The file could not be opened.', reasons: [], retry: true };
  }
  try {
    JSON.parse(body);
  } catch {
    return NOT_JSON;
  }
  const saved = await tryApiFetch<unknown>('/api/story/graphs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  return saved.ok ? null : readRefusal(saved.error);
}

export function StoryImport({ onImported }: { onImported: () => void }) {
  const [step, setStep] = useState<Step>({ kind: 'idle' });
  const input = useRef<HTMLInputElement>(null);
  /** The page's latest reader, or null once this control is gone: the game can change while a file is sent. */
  const imported = useRef<(() => void) | null>(onImported);
  useEffect(() => {
    imported.current = onImported;
    return () => {
      imported.current = null;
    };
  }, [onImported]);

  const take = async (file: File) => {
    setStep({ kind: 'sending', file });
    const why = await send(file);
    if (!imported.current) return;
    if (why) setStep({ kind: 'refused', file, why });
    else imported.current();
  };

  const sending = step.kind === 'sending';
  /** The button is off while a file is sent, which can take the keyboard's place on the page with it. */
  const button = useRef<HTMLButtonElement>(null);
  const wasRefused = step.kind === 'refused';
  useEffect(() => {
    if (wasRefused && document.activeElement === document.body) button.current?.focus();
  }, [wasRefused]);
  const why = step.kind === 'refused' ? step.why : null;
  return (
    <div className="flex flex-col items-center pb-16">
      <h1 className="sr-only">Story map</h1>
      <EmptyState
        className="pb-4"
        icon={GitBranch}
        title="No stories yet"
        description="Import a story to see its acts, choices and endings on the map. It is a .json file in the pof.storygraph/1 format. Poof checks it and keeps a copy; your file is not changed."
      />
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        aria-label="Story file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          // Emptied, so the same file can be picked again after it was corrected.
          e.target.value = '';
          if (file) void take(file);
        }}
      />
      <Button ref={button} size="lg" loading={sending} loadingLabel="Importing…" leftIcon={<Upload className="h-4 w-4" aria-hidden="true" />} onClick={() => input.current?.click()}>
        {why ? 'Choose another file' : 'Import a story'}
      </Button>
      <p role="status" className="sr-only">{sending ? `Importing ${step.file.name}…` : ''}</p>
      {step.kind === 'refused' && why ? (
        <div className="mt-4 w-full max-w-lg px-6">
          {why.retry ? (
            <InlineErrorRetry message={why.headline} onRetry={() => void take(step.file)} />
          ) : (
            <div
              role="alert"
              className="rounded-md px-3 py-2 text-sm text-text [overflow-wrap:anywhere]"
              style={{ backgroundColor: `${STATUS_ERROR}${OPACITY_8}`, border: `1px solid ${STATUS_ERROR}${OPACITY_15}` }}
            >
              <p className="font-medium">{step.file.name} was not imported</p>
              <p className="mt-1">{why.headline}</p>
              {why.reasons.length > 0 ? (
                <ul className="mt-2 list-disc space-y-1 pl-5 text-text-muted">{why.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
      <p className="mt-6 px-6 text-center text-xs text-text-muted [overflow-wrap:anywhere]">The format is described in docs/architecture/storygraph-standard.md.</p>
    </div>
  );
}
