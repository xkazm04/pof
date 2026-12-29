import { afterEach, expect, it, vi } from "vitest";

import { Player } from "../../../../standard/packages/story-player/src/player";
import { testStore } from "../../../../standard/packages/story-player/src/state/store";
import { Mixer } from "../../../../standard/packages/story-player/src/audio/mixer";
import { standing } from "../../../../standard/packages/story-player/src/game";
import { FakeContext } from "../../../../standard/packages/story-player/test/fakeAudio";
import { GAME, SHA } from "../../../../standard/packages/story-player/test/fixtureGame";

afterEach(() => vi.useRealTimers());

it("auto-plays past a line whose speaker is muted while its take is still running", async () => {
  vi.useFakeTimers();
  const take = { id: "t1", blobSha: SHA("9"), voiceId: "v", chars: 17, at: GAME.createdAt };
  const game = {
    ...GAME,
    screens: GAME.screens.map((screen) => screen.id === GAME.start
      ? { ...screen, lines: screen.lines.map((line) => line.id === "l1" ? { ...line, takes: [take] } : line) }
      : screen),
  };
  const context = new FakeContext();
  context.state = "running";
  const mixer = new Mixer({
    context,
    media: () => "/voice",
    fetch: async () => new TextEncoder().encode("narration:30").buffer,
    prefs: { volumes: { main: 1, music: 1, sfx: 1, voice: 1 }, duck: true },
  });
  const player = new Player({ game, store: testStore() });
  await player.start(mixer);
  player.setPref("role:narrator", 0);
  player.setPref("waitVoice", 1);
  player.setPref("auto", 2);
  player.takeItem("title", "new");

  const line = () => {
    const { game, play } = player.snapshot();
    return standing(game, play)?.line?.id;
  };
  expect(line()).toBe("l1");
  await vi.advanceTimersByTimeAsync(3_000);
  context.pass(3);

  expect(line()).toBe("l2");
});
