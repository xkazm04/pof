'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { tryApiFetch } from '@/lib/api-utils';
import { LoadingRow } from '@/components/ui/LoadingRow';
import { InlineErrorRetry } from '@/components/ui/InlineErrorRetry';
import { OrreryView, type OrreryDataset, type OrreryExtraContext } from '@/components/story/orrery/OrreryView';
import { StoryImport } from '@/components/story/StoryImport';
import { WalkControl } from '@/components/story/WalkControl';
import type { WalkResult, WalkStart } from '@/components/story/useStoryWalk';
import { mergeWalkEvidence } from '@/lib/story/orrery/walk';
import { arrivalGame, useActiveGame, useActiveGameUrlSync } from '@/stores/activeGameStore';
import { GtaiCampaignMap } from '@/components/story/GtaiCampaignMap';
import { ok, type Result } from '@/types/result';
import type { StoredStoryGraph, StoryGraphSummary } from '@/lib/story/story-db-conn';

const keyOf = (s: StoryGraphSummary) => s.id;
const labelOf = (s: StoryGraphSummary) => `${s.name} · ${s.nodeCount.toLocaleString()} nodes`;

/** A stored story that could not be read: which one, and the server's reason. */
interface FailedStory {
  summary: StoryGraphSummary;
  error: string;
}

type LoadState =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'empty' }
  | { kind: 'ready'; summaries: StoryGraphSummary[]; first: OrreryDataset; failed: FailedStory | null };

/** One stored story with its body, ready to draw. */
async function fetchStory(s: StoryGraphSummary): Promise<Result<OrreryDataset, string>> {
  const body = await tryApiFetch<StoredStoryGraph>(
    `/api/story/graphs/${encodeURIComponent(s.graphId)}?project=${encodeURIComponent(s.project)}`,
  );
  if (!body.ok) return body;
  const d = body.data;
  return ok({ key: keyOf(s), label: labelOf(s), graph: d.graph, project: d.project, graphId: d.graphId, hash: d.hash });
}

/**
 * The list of stored stories and the body of ONE of them: the active game's own story when it has
 * one, else the newest. The other bodies are read when they are picked, because a story can be
 * thousands of nodes and only one is drawn. A story that cannot be read is named and the next one is
 * drawn. Pure async: returns the next state, never sets it.
 */
async function fetchStories(gameId: string): Promise<LoadState> {
  const list = await tryApiFetch<StoryGraphSummary[]>('/api/story/graphs');
  if (!list.ok) return { kind: 'error', message: list.error };
  const summaries = list.data;
  if (summaries.length === 0) return { kind: 'empty' };
  const own = summaries.filter((s) => s.project === gameId);
  let failed: FailedStory | null = null;
  for (const s of [...own, ...summaries.filter((x) => x.project !== gameId)]) {
    const story = await fetchStory(s);
    if (story.ok) return { kind: 'ready', summaries, first: story.data, failed };
    failed ??= { summary: s, error: story.error };
  }
  return { kind: 'error', message: failed?.error ?? 'no story could be read' };
}

/**
 * /story — the story map, for the ACTIVE game (`?g=` wins on arrival, the store remembers, as on
 * /status). GTAI shows its campaign, composed from its quest packages (`GtaiCampaignMap`, ticket
 * F-11); every other game shows the stored graphs below. Rendered only after hydration, so the
 * first frame never fetches the wrong game's map.
 */
export function StoryMap() {
  useActiveGameUrlSync();
  const { gameId: stored, hydrated } = useActiveGame();
  if (!hydrated) return <LoadingRow label="Loading story map…" />;
  // The URL sync adopts `?g=` in an effect, AFTER this render; reading the arrival game here keeps
  // `/story?g=gtai` from first mounting (and fetching) the remembered game's map.
  const gameId = arrivalGame(window.location.search, stored);
  return gameId === 'gtai' ? <GtaiCampaignMap /> : <StoredStoryMap gameId={gameId} />;
}

/**
 * The stored-graph story map. Reads every imported `pof.storygraph/1` document from the
 * `story_graphs` table (via `/api/story/graphs`) and renders them in the Orrery.
 *
 * PoF is a READER of the standard: graphs arrive through `POST /api/story/graphs`
 * (the importer validates them; with no story yet, `StoryImport` offers it here); this surface never authors or edits one. The Walk control runs
 * the bounded walker over a stored graph (`POST /api/story/walk`, in memory, writes nothing); its
 * SAMPLED evidence is merged under the document's imported evidence for the lens, and its findings
 * show as leads.
 */
function StoredStoryMap({ gameId }: { gameId: string }) {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  /** Counts the reads: only the newest one may answer, whether the page or Retry asked. */
  const reads = useRef(0);

  const read = useCallback(() => {
    const mine = ++reads.current;
    void fetchStories(gameId).then((next) => {
      if (reads.current === mine) setState(next);
    });
  }, [gameId]);

  useEffect(() => {
    read();
    return () => {
      reads.current++;
    };
  }, [read]);

  const retry = useCallback(() => {
    setState({ kind: 'loading' });
    read();
  }, [read]);

  /** A story was just imported here: the control that held the focus is gone, so the map takes it. */
  const [arrived, setArrived] = useState(false);
  const showImported = useCallback(() => {
    setArrived(true);
    retry();
  }, [retry]);

  if (state.kind === 'loading') return <LoadingRow label="Loading story graphs…" />;
  if (state.kind === 'error') {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <InlineErrorRetry message={`Could not load story graphs: ${state.message}`} onRetry={retry} />
      </div>
    );
  }
  if (state.kind === 'empty') {
    return <StoryImport onImported={showImported} />;
  }
  return <StoryOrrery key={state.first.key} summaries={state.summaries} first={state.first} failed={state.failed} arrived={arrived} />;
}

/** The Orrery, the stories read so far, and the per-story walk results it reads. */
function StoryOrrery({ summaries, first, failed, arrived }: { summaries: StoryGraphSummary[]; first: OrreryDataset; failed: FailedStory | null; arrived: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (arrived && document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
  }, [arrived]);
  const [loaded, setLoaded] = useState<OrreryDataset[]>(() => [first]);
  const [activeKey, setActiveKey] = useState(first.key);
  const [reading, setReading] = useState<StoryGraphSummary | null>(null);
  const [problem, setProblem] = useState<FailedStory | null>(failed);
  /** The latest pick. An answer for an earlier one is kept but does not take the wheel. */
  const wanted = useRef(first.key);
  const options = useMemo(() => summaries.map((s) => ({ key: keyOf(s), label: labelOf(s) })), [summaries]);

  const pick = useCallback(
    (key: string) => {
      wanted.current = key;
      setProblem(null);
      const summary = summaries.find((s) => keyOf(s) === key);
      if (!summary || loaded.some((d) => d.key === key)) {
        setReading(null);
        setActiveKey(key);
        return;
      }
      setReading(summary);
      void fetchStory(summary).then((story) => {
        if (story.ok) setLoaded((prev) => (prev.some((d) => d.key === key) ? prev : [...prev, story.data]));
        if (wanted.current !== key) return;
        setReading(null);
        if (story.ok) setActiveKey(key);
        else setProblem({ summary, error: story.error });
      });
    },
    [summaries, loaded],
  );

  const datasets = loaded;
  const [walks, setWalks] = useState<Record<string, WalkResult>>({});
  const dataset = datasets.find((d) => d.key === activeKey) ?? datasets[0];
  const walk = walks[dataset.key] ?? null;

  // Read against the STORED hash: the walker pinned its run to exactly that, so its cells verify.
  const merged = useMemo(
    () => (walk ? mergeWalkEvidence(dataset.graph, dataset.hash ?? '', walk.report) : null),
    [walk, dataset],
  );

  const target = useMemo(
    () => (dataset.project && dataset.graphId ? { project: dataset.project, graphId: dataset.graphId } : null),
    [dataset],
  );

  const handleDone = useCallback(
    (key: string) => (result: WalkResult) => setWalks((prev) => ({ ...prev, [key]: result })),
    [],
  );

  // A walk belongs to its story, not to the control: it runs on while another story is shown.
  const [jobs, setJobs] = useState<Record<string, WalkStart | null>>({});
  const handleJob = useCallback(
    (key: string) => (job: WalkStart | null) => setJobs((prev) => ({ ...prev, [key]: job })),
    [],
  );

  const renderExtra = useCallback(
    (ctx: OrreryExtraContext) => (
      <WalkControl
        key={ctx.datasetKey}
        target={target}
        last={walk}
        merged={merged}
        model={ctx.model}
        selected={ctx.selected}
        lens={ctx.lens}
        onLens={ctx.onLens}
        onDone={handleDone(ctx.datasetKey)}
        job={jobs[ctx.datasetKey] ?? null}
        onJob={handleJob(ctx.datasetKey)}
      />
    ),
    [target, walk, merged, handleDone, jobs, handleJob],
  );

  return (
    <div className="flex h-full flex-col">
      <h1 ref={heading} tabIndex={-1} className="sr-only">Story map</h1>
      {reading ? <LoadingRow variant="inline" className="px-6 pb-2" label={`Loading ${reading.name}…`} /> : null}
      {problem ? (
        <div className="px-6 pb-2">
          <InlineErrorRetry
            message={`Could not load ${problem.summary.name}: ${problem.error}`}
            onRetry={() => pick(keyOf(problem.summary))}
            onDismiss={() => setProblem(null)}
          />
        </div>
      ) : null}
      <div className="min-h-0 flex-1">
        <OrreryView
          datasets={datasets}
          options={options}
          activeKey={dataset.key}
          onActiveKeyChange={pick}
          evidence={merged}
          leads={walk?.report.findings ?? null}
          renderExtra={renderExtra}
          className="h-full"
        />
      </div>
    </div>
  );
}
