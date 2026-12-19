/**
 * The executor conformance sequence: the eleven steps of the executor contract (`Executor` in
 * `@pof-std/engine-render3d`), run on a fresh executor of the cell's kind after the probe. Pure: no DOM is touched
 * here; the caller makes the executor and gives the init options (its canvas included). Every step is recorded,
 * whatever the earlier ones answered, and a step that throws is a failed step with the error as its detail.
 */
import { NOT_INITIALISED, buildConformanceScene } from '@pof-std/engine-render3d';
import type { Executor, ExecutorInit, ResourceBytes } from '@pof-std/engine-render3d';

export interface ConformanceStep {
  name: string;
  ok: boolean;
  detail: string;
}

export const CONFORMANCE_STEPS = [
  'not-initialised', 'seq-gap', 'unknown-id', 'bad-resource', 'revision-gap', 'missing-mesh', 'no-draw-list', 'mid-tone',
  'wide-id', 'second-init', 'destroy-then-use',
] as const;

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const json = (v: unknown): string => JSON.stringify(v);

/** Throws `want`'s message when `ok` is false. */
function expect(ok: boolean, want: string): void {
  if (!ok) throw new Error(want);
}

/** Every byte entry but wasmMemory, which a refused batch may grow by decoding it and which is not executor state. */
function owned(b: ResourceBytes): string {
  const { wasmMemory: _wasmMemory, ...rest } = b;
  return json(rest);
}

/** Runs the sequence on `make()`'s executor; destroys it at the end, whatever happened. */
export async function runConformance(make: () => Promise<Executor>, init: ExecutorInit): Promise<ConformanceStep[]> {
  const steps: ConformanceStep[] = [];
  const s = buildConformanceScene();
  const ex = await make();
  let initFailure: string | undefined = 'init was not called';
  const step = async (name: (typeof CONFORMANCE_STEPS)[number], run: () => Promise<string | void> | string | void): Promise<void> => {
    try {
      if (name !== 'not-initialised' && initFailure !== undefined) throw new Error(`not run: ${initFailure}`);
      steps.push({ name, ok: true, detail: (await run()) ?? '' });
    } catch (e) {
      steps.push({ name, ok: false, detail: message(e) });
    }
  };
  const throwsNotInitialised = (call: () => unknown, what: string): void => {
    let thrown: unknown;
    try {
      call();
    } catch (e) {
      thrown = e;
    }
    expect(thrown !== undefined, `${what} did not throw`);
    expect(message(thrown) === NOT_INITIALISED, `${what} threw '${message(thrown)}', not '${NOT_INITIALISED}'`);
  };

  try {
    await step('not-initialised', () => throwsNotInitialised(() => ex.stats(), 'stats() before init'));
    // Init is between the steps, not one of them: if it fails, every later step records why it did not run.
    try {
      const r = await ex.init(init);
      initFailure = r.ok ? undefined : `init failed: ${r.reason}: ${r.detail}`;
    } catch (e) {
      initFailure = `init threw: ${message(e)}`;
    }
    await step('seq-gap', async () => {
      const gap = await ex.applyResources(s.seqGap);
      expect(!gap.ok && gap.reason === 'seq-gap', `seq 2 first answered ${json(gap)}, not seq-gap`);
      const one = await ex.applyResources(s.resources);
      expect(one.ok && one.seq === 1, `seq 1 then answered ${json(one)}`);
    });
    await step('unknown-id', async () => {
      const r = await ex.applyResources(s.unknownRelease);
      expect(!r.ok && r.reason === 'unknown-id', `a release of mesh 77 answered ${json(r)}, not unknown-id`);
      expect(ex.stats().appliedResourceSeq === 1, `the refused batch moved the seq to ${ex.stats().appliedResourceSeq}`);
      const two = await ex.applyResources(s.second);
      expect(two.ok && two.seq === 2, `seq 2 after the refusal answered ${json(two)}`);
    });
    await step('bad-resource', async () => {
      const before = owned(ex.stats().resourceBytes);
      const colour = await ex.applyResources(s.badColour);
      expect(!colour.ok && colour.reason === 'failed', `a baseColor of 256 answered ${json(colour)}, not failed`);
      const index = await ex.applyResources(s.badIndex);
      expect(!index.ok && index.reason === 'failed', `an index past the vertex count answered ${json(index)}, not failed`);
      const after = ex.stats();
      expect(after.appliedResourceSeq === 2, `the refused batches moved the seq to ${after.appliedResourceSeq}`);
      expect(owned(after.resourceBytes) === before, `the refused batches changed resourceBytes: ${before} -> ${owned(after.resourceBytes)}`);
      return `${!colour.ok ? colour.detail : ''}; ${!index.ok ? index.detail : ''}`;
    });
    await step('revision-gap', () => {
      const r = ex.applyWorld(s.revisionGap);
      expect(!r.ok && r.refusal.reason === 'revision-gap', `revision 2 first answered ${json(r)}, not revision-gap`);
      expect(ex.stats().appliedRevision === 0, `the world moved to revision ${ex.stats().appliedRevision}`);
    });
    let capture: Awaited<ReturnType<Executor['capture']>> | undefined;
    await step('missing-mesh', async () => {
      const r = ex.applyWorld(s.world);
      expect(r.ok, `revision 1 answered ${json(r)}`);
      capture = await ex.capture(s.frame);
      const skipped = ex.stats().skippedInstances;
      expect(skipped === 1, `skippedInstances is ${skipped}, not 1`);
    });
    await step('no-draw-list', async () => {
      const pick = () => {
        const t = ex.stats();
        return { instances: t.instances, skippedInstances: t.skippedInstances, drawCalls: t.drawCalls, ignoredHandles: t.ignoredHandles };
      };
      expect(capture !== undefined, 'no capture of the open frame');
      const all = pick();
      expect(json(all) === json(s.expect.all), `without a list: ${json(all)}, not ${json(s.expect.all)}`);
      await ex.capture(s.subsetFrame);
      const subset = pick();
      expect(json(subset) === json(s.expect.subset), `a strict subset: ${json(subset)}, not ${json(s.expect.subset)}`);
      await ex.capture(s.staleFrame);
      const stale = pick();
      expect(json(stale) === json(s.expect.stale), `with a stale handle: ${json(stale)}, not ${json(s.expect.stale)}`);
    });
    await step('mid-tone', () => {
      const c = capture;
      if (!c) throw new Error('no capture of the open frame');
      const p = s.midTone.y * c.width + s.midTone.x;
      const got = Array.from(c.color.subarray(p * 4, p * 4 + 4));
      expect(json(got) === json(s.midTone.color), `colour at (${s.midTone.x}, ${s.midTone.y}) is ${got.join(',')}, not ${s.midTone.color.join(',')}`);
    });
    await step('wide-id', () => {
      const c = capture;
      if (!c) throw new Error('no capture of the open frame');
      const got = c.entityIds[s.wideId.y * c.width + s.wideId.x];
      expect(got === s.wideId.entityId, `entity id at (${s.wideId.x}, ${s.wideId.y}) is ${got}, not ${s.wideId.entityId}`);
    });
    await step('second-init', async () => {
      const r = await ex.init(init);
      expect(!r.ok && r.reason === 'init-failed' && r.detail === 'already initialised', `a second init answered ${json(r)}`);
    });
    await step('destroy-then-use', () => {
      ex.destroy();
      throwsNotInitialised(() => ex.stats(), 'stats() after destroy');
    });
  } finally {
    try {
      ex.destroy();
    } catch {
      // A throwing destroy does not change the steps already recorded.
    }
  }
  return steps;
}
