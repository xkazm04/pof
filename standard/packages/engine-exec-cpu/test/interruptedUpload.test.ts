import { expect, it } from 'vitest';
import { flatMaterial } from '@pof-std/engine-render3d';
import { createCpuExecutor } from '@pof-std/engine-exec-cpu';

it('refuses an upload whose CPU executor was destroyed before the upload settled', async () => {
  const executor = createCpuExecutor();
  const options = { api: 'cpu', width: 16, height: 16 } as const;
  const resources = { seq: 1, commands: [flatMaterial(1, [255, 255, 255, 255])] };

  expect((await executor.init(options)).ok).toBe(true);
  try {
    const upload = executor.applyResources(resources);
    executor.destroy();
    expect((await executor.init(options)).ok).toBe(true);

    const interrupted = await upload;
    expect((await executor.applyResources(resources)).ok).toBe(true);
    expect(interrupted.ok).toBe(false);
  } finally {
    executor.destroy();
  }
});
