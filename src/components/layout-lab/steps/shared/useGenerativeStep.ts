'use client';

import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useLabStep, useLabPipelineStore } from '../../labPipelineStore';
import { readHistory, makeBatch, appendBatch, selectCandidate, historyData, nextSeq } from './genHistory';
import { withProduceDirection, readProduceDirection } from '@/lib/catalog/produceDirection';
import type { GenCandidate, GenHistory } from './genHistory';
import type { LabStepArtifact, StepOutput } from '../../labPipelineStore';

type RawCandidate = Omit<GenCandidate, 'id'>;

/**
 * The ONE browse→compare→select generative engine, shared by the generic
 * `ArchetypeStep` gallery view and the bespoke Items generators (`ItemArt`).
 * Both used to hand-roll the same generate/reselect closures against `produceFrom`
 * with two copies of the batch-append logic — this hook is the single source.
 *
 * Contract (unchanged behavior):
 *  - `generate(direction, prompt)` appends a *kept* batch and auto-selects its first
 *    candidate. It builds from the step's LIVE persisted data inside `produceFrom`
 *    (not this render's closure), so two dispatches in one frame serialize instead of
 *    clobbering a batch; `nextSeq` keeps batch ids unique across pruning.
 *  - While `hold` is true (the generated art is still being read) a `generate` is kept, not run: its
 *    candidates would be built from an empty list and recorded as swatches. It runs once the read has
 *    answered or failed, the last call wins, and it is dropped when the entity or the step changed meanwhile.
 *    `waiting` says one is held.
 *  - `reselect(candidateId)` projects an older candidate's payload back to top-level.
 *  - `base` is the step's non-history StepOutput (its `ueAssets` / `links` / static
 *    `data`); it is spread on every write and its `data` seeds `historyData` so the
 *    selected candidate's payload overrides the static fields. Pass it MEMOIZED (e.g.
 *    `useMemo(() => spec.produce(entity), …)`) so the derivation doesn't re-allocate
 *    every render.
 *
 * `history` is memoized on the artifact's `data` reference (like StaticStepFrame's
 * acceptance memo), so `readHistory` doesn't re-parse on every render.
 */
export function useGenerativeStep(
  entityId: string,
  step: string,
  candidates: (direction: string, seq: number) => RawCandidate[],
  base?: StepOutput,
  hold = false,
): {
  art: LabStepArtifact | undefined;
  history: GenHistory;
  generate: (direction: string, prompt: string) => void;
  reselect: (candidateId: string) => void;
  waiting: boolean;
} {
  const art = useLabStep(entityId, step);
  const produceFrom = useLabPipelineStore((s) => s.produceFrom);
  const history = useMemo(() => readHistory(art?.data), [art?.data]);

  const run = (direction: string, prompt: string) => {
    produceFrom(entityId, step, (prevData) => {
      const live = readHistory(prevData);
      const seq = nextSeq(live);
      const batch = makeBatch({ seq, at: new Date().toISOString(), direction, prompt, candidates: candidates(direction, seq) });
      // The batch already carries its own direction/prompt; the top-level stamp makes a
      // gallery artifact report the LAST direction that drove it in the same shape every
      // other step uses (one key the Raw artifact panel + the server row can both read).
      return withProduceDirection(
        { ...(base ?? {}), data: historyData(appendBatch(live, batch), base?.data) },
        { direction, prompt },
      );
    });
  };

  const held = useRef<{ direction: string; prompt: string } | null>(null);
  const [asked, setAsked] = useState(false);
  const generate = (direction: string, prompt: string) => {
    if (!hold) { run(direction, prompt); return; }
    held.current = { direction, prompt };
    setAsked(true);
  };
  const release = useEffectEvent(() => {
    const call = held.current;
    held.current = null;
    if (call) run(call.direction, call.prompt);
  });
  // Another entity or step is on screen: the call was for the one before. (A cleanup runs before the release below.)
  useEffect(() => () => { held.current = null; setAsked(false); }, [entityId, step]);
  useEffect(() => { if (!hold) release(); }, [hold]);

  const reselect = (candidateId: string) => {
    produceFrom(entityId, step, (prevData) => {
      // Re-selecting doesn't produce, so the recorded direction stamp must SURVIVE the
      // rewrite (the base output has none — it would otherwise be silently dropped).
      const prevStamp = readProduceDirection(prevData);
      return withProduceDirection(
        { ...(base ?? {}), data: historyData(selectCandidate(readHistory(prevData), candidateId), base?.data) },
        prevStamp ?? undefined,
      );
    });
  };

  return { art, history, generate, reselect, waiting: hold && asked };
}
