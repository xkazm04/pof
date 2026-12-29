import { expect, it } from 'vitest';
import { poseAt, rig, rootedWorld } from '../../../../standard/packages/engine-stream/test/runtimeWorld';

it('shows the last completed tick in frames drawn during a resource upload', async () => {
  const world = await rootedWorld();
  const { runtime, executor } = await rig(world, { deterministic: true });
  const viewport = { width: 32, height: 32 };
  runtime.setCamera(poseAt(world, 0, 0));
  let completed = await runtime.settle();
  runtime.setLighting({ look: 'realistic-v1' });

  const apply = executor.applyResources.bind(executor);
  let frameDuringUpload: number | undefined;
  executor.applyResources = async (batch) => {
    frameDuringUpload = runtime.frame(viewport).tick;
    return apply(batch);
  };

  runtime.setCamera(poseAt(world, 7, 7));
  for (let i = 0; i < 100 && frameDuringUpload === undefined; i++) {
    const next = await runtime.tick();
    if (frameDuringUpload !== undefined) {
      expect(runtime.frame(viewport).tick).toBe(next.tick);
      expect(frameDuringUpload).toBe(completed.tick);
      return;
    }
    completed = next;
  }
  expect(frameDuringUpload, 'moving across the world should upload resources').toBeDefined();
});
