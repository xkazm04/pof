'use client';

/** The page's calls to `/api/copies`, and how it says a copy's time. */
import { useCallback, useEffect, useState } from 'react';
import { tryApiFetch } from '@/lib/api-utils';
import { STATUS_GATE_HEADER } from '@/lib/game-status/gateHeader';
import type { CopiesStatus, CopyOutcome, PendingRestore } from '@/lib/copies/types';
import { err, type Result } from '@/types/result';

const URL_ = '/api/copies';
const RESTORE = '/api/copies/restore';

/** "Copy now". With `POF_OPERATOR_TOKEN` set the server wants the page token, which only this computer's page gets. */
async function copyNow(): Promise<Result<CopyOutcome, string>> {
  const gate = await tryApiFetch<{ token: string }>(RESTORE);
  return tryApiFetch<CopyOutcome>(URL_, { method: 'POST', ...(gate.ok ? { headers: { [STATUS_GATE_HEADER]: gate.data.token } } : {}) });
}

/** A restore write: a page token minted for this click, then the write. */
async function gated<T>(method: 'POST' | 'DELETE', body?: unknown): Promise<Result<T, string>> {
  const gate = await tryApiFetch<{ token: string }>(RESTORE);
  if (!gate.ok) return err(`${gate.error} Nothing was changed.`);
  return tryApiFetch<T>(RESTORE, {
    method,
    headers: { 'Content-Type': 'application/json', [STATUS_GATE_HEADER]: gate.data.token },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

export interface Copies {
  status: CopiesStatus | null;
  /** Why the copies could not be read, or why the last press did nothing. */
  problem: string | null;
  busy: boolean;
  copyNow: () => Promise<void>;
  restore: (name: string) => Promise<void>;
  withdraw: () => Promise<void>;
  /** Keep the empty database made where one was missing. */
  startEmpty: () => Promise<void>;
}

/** `on` false: nothing is asked yet. */
export function useCopies(on = true): Copies {
  const [status, setStatus] = useState<CopiesStatus | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const read = useCallback(async () => {
    const r = await tryApiFetch<CopiesStatus>(URL_);
    if (r.ok && Array.isArray(r.data?.copies)) setStatus(r.data);
    else setProblem(`The copies could not be read: ${r.ok ? 'the server answered something else' : r.error}`);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the first read of server state
  useEffect(() => { if (on) void read(); }, [on, read]);
  const press = useCallback(async (act: () => Promise<Result<unknown, string>>) => {
    setBusy(true);
    setProblem(null);
    const r = await act();
    if (!r.ok) setProblem(r.error);
    await read();
    setBusy(false);
  }, [read]);
  return {
    status,
    problem,
    busy,
    copyNow: () => press(copyNow),
    restore: (name) => press(() => gated<PendingRestore>('POST', { name })),
    withdraw: () => press(() => gated<null>('DELETE')),
    startEmpty: () => press(() => gated<null>('POST', { startEmpty: true })),
  };
}
