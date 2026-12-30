'use client';

import { useEffect, useState } from 'react';

type Read<T> = { data: T } | { error: string };

export function useSeriesRead<T>(load: (signal: AbortSignal) => Promise<T>, revision = 0) {
  const [result, setResult] = useState<{ load: typeof load; revision: number; value: Read<T> }>();
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal).then(
      (data) => { if (!controller.signal.aborted) setResult({ load, revision, value: { data } }); },
      (error: unknown) => {
        if (!controller.signal.aborted) setResult({ load, revision, value: { error: error instanceof Error ? error.message : String(error) } });
      },
    );
    return () => controller.abort();
  }, [load, revision]);
  return result?.load === load && result.revision === revision ? result.value : undefined;
}
