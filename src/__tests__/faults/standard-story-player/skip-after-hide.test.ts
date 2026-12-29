import { afterEach, expect, it, vi } from "vitest";

import { Player } from "../../../../standard/packages/story-player/src/player";
import { testStore } from "../../../../standard/packages/story-player/src/state/store";
import { standing } from "../../../../standard/packages/story-player/src/game";
import { GAME } from "../../../../standard/packages/story-player/test/fixtureGame";

afterEach(() => vi.useRealTimers());

it("stays at the same line after hiding and restoring words during skip", async () => {
  vi.useFakeTimers();
  const player = new Player({ game: GAME, store: testStore() });
  await player.start();
  player.setPref("skipUnseen", 1);
  player.takeItem("title", "new");
  player.skip();

  const line = () => {
    const { game, play } = player.snapshot();
    return standing(game, play)?.line?.id;
  };
  expect(line()).toBe("l2");
  player.hideWords();
  await vi.advanceTimersByTimeAsync(1_000);
  player.press();
  await vi.advanceTimersByTimeAsync(1_000);

  expect(line()).toBe("l2");
});
