import { afterEach, expect, it, vi } from "vitest";

import { Player } from "../../../../standard/packages/story-player/src/player";
import { testStore } from "../../../../standard/packages/story-player/src/state/store";
import { GAME } from "../../../../standard/packages/story-player/test/fixtureGame";

afterEach(() => vi.useRealTimers());

it("excludes time in a gallery replay from the next save of the main story", async () => {
  vi.useFakeTimers();
  const store = testStore();
  const player = new Player({ game: GAME, store });
  await player.start();
  player.takeItem("title", "new");
  await vi.advanceTimersByTimeAsync(2_000);
  await player.quickSave();

  player.close();
  player.takeItem("menu", "title");
  player.takeItem("title", "gallery");
  player.takeItem("gallery", GAME.start);
  expect(player.snapshot().replay).toBe(true);
  await vi.advanceTimersByTimeAsync(60_000);
  player.close();
  player.close();
  player.takeItem("title", "continue");
  await player.quickSave();

  const kept = await store.read(GAME.slug);
  if (!kept.ok) throw new Error(kept.error.message);
  expect(kept.value.saves.filter((save) => save.slot.startsWith("quick-")).map((save) => save.playMs)).toEqual([2_000, 2_000]);
});
