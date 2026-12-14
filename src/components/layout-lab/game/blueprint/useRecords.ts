'use client';
import { useCallback, useEffect, useState } from 'react';
import type { ZodType } from 'zod';
import { tryApiFetch } from '@/lib/api-utils';
import { useArtifactCacheVersion } from '@/components/layout-lab/labArtifactCache';
import { subscribeToVerdicts } from '@/components/layout-lab/hooks/useStepJudgeVerdicts';
import { productionSchema } from '@/lib/games/blueprint/production';
import { castSchema, type CastPerson } from '@/lib/games/blueprint/cast';

interface Read<T> { data: T | null; error: string | null }

function useRead<T>(url: string, schema: ZodType<T>, version = 0) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Read<T>>({ data: null, error: null });
  const refresh = useCallback(() => setAttempt(n => n + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void tryApiFetch<unknown>(url, { signal }).then(response => {
      if (signal.aborted) return;
      if (!response.ok) {
        setResult({ data: null, error: response.error });
        return;
      }
      const parsed = schema.safeParse(response.data);
      setResult(parsed.success ? { data: parsed.data, error: null } : { data: null, error: 'Unexpected game record format' });
    });
    return () => controller.abort();
  }, [url, schema, version, attempt]);
  useEffect(() => {
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [refresh]);
  return { ...result, refresh, setResult };
}

export function useRecords() {
  const version = useArtifactCacheVersion();
  const production = useRead('/api/games/blueprint', productionSchema, version);
  const cast = useRead('/api/games/blueprint/cast', castSchema);
  useEffect(() => subscribeToVerdicts(production.refresh), [production.refresh]);
  function onSaved(person: CastPerson) {
    cast.setResult(prev => prev.data ? { ...prev, data: { ...prev.data,
      people: prev.data.people.map(p => p.game === person.game && p.id === person.id ? person : p),
    } } : prev);
  }
  return { production, cast, onSaved };
}
