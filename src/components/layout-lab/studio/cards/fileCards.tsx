'use client';

/**
 * Worktree files on the board: `doc` (Markdown, `MarkdownProse`), `code` (`CodeViewer`, optional focus line) and
 * `diff` (the thread branch's change as a unified git diff). All three read `GET studioUrls.file` — the server
 * resolves the path inside the thread's worktree and refuses anything outside it. A file the server cut short says
 * so under the card.
 *
 * The diff is drawn as a plain unified-diff block, not `PromptDiffView`: that view computes its own word diff of
 * two texts, and handing it one git patch would draw a diff of a diff. Each line keeps git's own `+` / `-` prefix as
 * well as its colour, so the change never reads by hue alone.
 */
import type { ReactNode } from 'react';
import { LoadingRow } from '@/components/ui/LoadingRow';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import { MarkdownProse } from '@/components/ui/MarkdownProse';
import { CodeViewer } from '@/components/ui/CodeViewer';
import type { LabTheme } from '@/components/layout-lab/theme';
import { fileTextOf, fileUrl, useStudioRead, type FileText } from '../studioData';
import type { CardProps } from './cardTypes';

const EXT_LANG: Record<string, string> = {
  ts: 'typescript', tsx: 'typescript', js: 'javascript', mjs: 'javascript', jsx: 'javascript', py: 'python', json: 'json',
  cpp: 'cpp', cc: 'cpp', h: 'cpp', hpp: 'cpp', c: 'c', ini: 'ini', cfg: 'ini', yaml: 'yaml', yml: 'yaml', sh: 'bash',
};
/** The highlighter language for a path (unknown -> plain text). Exported for tests. */
export function langOf(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  return EXT_LANG[ext] ?? 'text';
}

/** Read a worktree file and hand its text to `children`; loading / error / truncation are handled here once. */
function FileRead({ t, gameId, slug, q, what, children }: {
  t: LabTheme; gameId: string; slug: string; q: { path?: string; diff?: boolean; base?: string }; what: string; children: (f: FileText) => ReactNode;
}) {
  const { read, reread } = useStudioRead(fileUrl(gameId, slug, q), fileTextOf);
  if (read.kind === 'loading') return <LoadingRow variant="inline" label={`Reading ${what}…`} />;
  if (read.kind === 'error') return <InlineErrorRetry message={`${what} is unavailable (${read.message})`} onRetry={reread} />;
  return (
    <>
      {children(read.data)}
      {read.data.truncated && <p data-testid="studio-file-truncated" style={{ margin: 'var(--lab-s2) 0 0', fontSize: 'var(--lab-fs-xs)', color: t.warn }}>Cut short: the file is larger than the Studio reads; open it in the branch for the rest.</p>}
    </>
  );
}

export function DocCard({ t, gameId, slug, params }: CardProps<'doc'>) {
  return (
    <FileRead t={t} gameId={gameId} slug={slug} q={{ path: params.path }} what={params.path}>
      {(f) => (f.text.trim()
        ? <div style={{ color: t.text }}><MarkdownProse content={f.text} /></div>
        : <span style={{ fontSize: 'var(--lab-fs-sm)', color: t.muted }}>{params.path} is empty.</span>)}
    </FileRead>
  );
}

export function CodeCard({ t, gameId, slug, params }: CardProps<'code'>) {
  const name = params.path.split('/').pop() ?? params.path;
  return (
    <FileRead t={t} gameId={gameId} slug={slug} q={{ path: params.path }} what={params.path}>
      {(f) => <CodeViewer code={f.text} fileName={name} lang={langOf(params.path)} languageLabel={params.path} focusLine={params.focusLine ?? null} />}
    </FileRead>
  );
}

function lineKind(line: string): 'meta' | 'hunk' | 'add' | 'del' | 'ctx' {
  if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('diff ') || line.startsWith('index ')) return 'meta';
  if (line.startsWith('@@')) return 'hunk';
  if (line.startsWith('+')) return 'add';
  if (line.startsWith('-')) return 'del';
  return 'ctx';
}
const KIND_COLOR = { meta: 'var(--lab-muted)', hunk: 'var(--lab-ink)', add: 'var(--lab-ok)', del: 'var(--lab-bad)', ctx: 'var(--lab-text)' } as const;

export function DiffCard({ t, gameId, slug, params }: CardProps<'diff'>) {
  const what = params.path ? `the change to ${params.path}` : "the thread branch's change";
  return (
    <FileRead t={t} gameId={gameId} slug={slug} q={{ path: params.path, diff: true, base: params.base }} what={what}>
      {(f) => (!f.text.trim()
        ? <span style={{ fontSize: 'var(--lab-fs-sm)', color: t.muted }}>No change yet{params.base ? ` against ${params.base}` : ''}.</span>
        : (
          <pre data-testid="studio-diff" style={{ margin: 0, maxHeight: 420, overflow: 'auto', fontFamily: 'var(--lab-font-mono)', fontSize: 'var(--lab-fs-xs)', lineHeight: 1.55 }}>
            {f.text.split('\n').map((line, i) => {
              const kind = lineKind(line);
              return <div key={i} data-diff={kind} style={{ color: KIND_COLOR[kind], whiteSpace: 'pre' }}>{line || ' '}</div>;
            })}
          </pre>
        ))}
    </FileRead>
  );
}
