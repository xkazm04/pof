/**
 * The real `PlayStart`: the light player (`@pof-std/engine-play`) in this process. Imported lazily so
 * `--no-play` (and the tests that use it) never load vite.
 */
import type { PlayStart } from './run.ts';

export const startLightPlayer: PlayStart = async (gameDir, port) => {
  const { createPlayServer } = await import('@pof-std/engine-play');
  const r = await createPlayServer({ gameDir, port, lan: false, quiet: true });
  if (!r.ok) return r;
  const s = r.server;
  return { ok: true, player: { url: s.local[0] ?? `http://127.0.0.1:${s.port}/`, close: () => s.close() } };
};
