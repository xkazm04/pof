import fs from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { exploreRoot } from '@/lib/decision-studio/fileArea';
import { serveStudioFile } from '@/lib/decision-studio/fileServe';
import { studioMedia } from '@/lib/decision-studio/media';
import { readOption } from '@/lib/decision-studio/optionDetail';
import { addRound, openExploration } from '@/lib/decision-studio/studio';
import { setMeta } from '@/lib/game-status/writes';

function data<T>(result: { ok: true; data: T } | { ok: false; error: string }): T {
  if (!result.ok) throw new Error(result.error);
  return result.data;
}

it('publishes the SVG picture of an option as its media thumbnail', async () => {
  const gameId = 'studio-svg-thumbnail';
  const dimension = 'look.art';
  data(setMeta(gameId, { pitch: 'A game set in a flooded city.' }));
  const exploration = data(openExploration(gameId, dimension, 'What should the ferry emblem look like?'));
  const incoming = path.join(exploreRoot(gameId), 'incoming');
  fs.mkdirSync(incoming, { recursive: true });
  const svg = path.join(incoming, 'emblem.svg');
  fs.writeFileSync(svg, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>');
  const added = data(addRound(gameId, exploration.id, {
    by: 'agent', direction: 'Try a simple circular emblem.',
    variants: [{ kind: 'image', summary: 'A circular emblem', copyFrom: [svg] }],
  }));
  const variant = added.rounds[0].variants[0];
  const picture = readOption(gameId, variant.id)?.files.find((file) => file.kind === 'picture');
  expect(picture?.name).toMatch(/emblem\.svg$/);
  const response = await serveStudioFile(gameId, picture!.path, { origin: 'http://localhost' });
  expect(response.ok).toBe(true);
  await response.arrayBuffer();

  const item = studioMedia(gameId).dimensions[dimension]?.current?.variants.find((entry) => entry.variantId === variant.id);
  const pictureUrl = new URL(picture!.url, 'http://localhost');
  expect(item?.thumb && new URL(item.thumb, 'http://localhost').pathname).toBe(pictureUrl.pathname);
});
