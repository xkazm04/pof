import { afterEach, expect, it, vi } from "vitest";

import { Player } from "../src/player.ts";
import { testStore } from "../src/state/store.ts";
import { Mixer } from "../src/audio/mixer.ts";
import { standing } from "../src/game.ts";
import { FakeContext } from "./fakeAudio.ts";
import { GAME, SHA } from "./fixtureGame.ts";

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
