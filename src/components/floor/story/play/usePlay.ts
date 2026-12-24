'use client';

/**
 * "Play through the story" for one game: starts, follows and stops the walk of its imported story, then reads the leads.
 * It is held by the room, not by the pane, so choosing a quest does not stop the following.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { tryApiFetch } from '@/lib/api-utils';
import { floorRoutes } from '@/lib/floor/routes';
import { pageWrite } from '@/lib/floor/hallWrites';
import type { StoryLeadItem, StoryPlay } from '@/lib/floor/model/storyPlay';
import type { FloorStory } from '@/lib/floor/model/story';
import { useStoryWalk, type WalkStart, type WalkWriter } from './useStoryWalk';
import { changePlay, playOf, usePlayState } from './session';

const NONE: ReadonlyMap<string, readonly StoryLeadItem[]> = new Map();

export function usePlay(gameId: string, imported: FloorStory['imported']) {
  const state = usePlayState(gameId);
  const target = useMemo(() => (imported ? { graphId: imported.graphId, project: imported.project } : null), [imported]);
  const write = useCallback<WalkWriter>((url, method, body) => pageWrite(gameId, url, method, body), [gameId]);
  const walk = useStoryWalk(target, {
    write,
    job: state.job,
    onJob: useCallback((job: WalkStart | null) => changePlay(gameId, { job }), [gameId]),
    onDone: useCallback((r: { jobId: string }) => changePlay(gameId, { finished: r.jobId }), [gameId]),
  });

  const [tries, setTries] = useState(0);
  const { finished } = state;
  useEffect(() => {
    if (!finished) return;
    let live = true;
    void tryApiFetch<StoryPlay>(floorRoutes.storyPlay(gameId, finished)).then((r) => {
      if (!live || playOf(gameId).finished !== finished) return;
      changePlay(gameId, r.ok ? { leads: r.data, finished: null, error: null } : { error: r.error });
    });
    return () => { live = false; };
  }, [gameId, finished, tries]);

  const start = () => { changePlay(gameId, { leads: null, finished: null, error: null }); void walk.start(); };
  const reread = () => { changePlay(gameId, { error: null }); setTries((n) => n + 1); };
  /** A newer story was added since: the leads say nothing about the board any more. */
  const old = !!state.leads && (state.leads.outdated || state.leads.hash !== imported?.hash);
  const byQuest = useMemo(() => {
    if (!state.leads || old) return NONE;
    const m = new Map<string, StoryLeadItem[]>();
    for (const x of state.leads.items) if (x.quest) m.set(x.quest, [...(m.get(x.quest) ?? []), x]);
    return m;
  }, [state.leads, old]);
  return { phase: walk.phase, stopError: walk.stopError, stop: walk.stop, start, reread, leads: state.leads, error: state.error, old, byQuest, reading: !!finished && !state.error };
}
export type Play = ReturnType<typeof usePlay>;
