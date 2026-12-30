import path from 'node:path';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';
import { serveMedia } from '@/lib/floor/read/media';

it('fits a photo with EXIF rotation to the requested thumbnail width', async () => {
  const root = makeTempDir('rotated-thumbnail-');
  const file = 'reference.jpg';
  await sharp({ create: { width: 64, height: 192, channels: 3, background: '#3478a6' } })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .toFile(path.join(root, file));

  const response = await serveMedia('pof', file, null, {
    gameRoot: root, pofDir: path.join(root, 'poof-files'),
  }, { w: '96' });
  expect(response.status).toBe(200);

  const thumbnail = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
  expect(thumbnail.autoOrient.width).toBe(96);
});
