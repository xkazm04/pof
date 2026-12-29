import { expect, it } from "vitest";

import { validateGame } from "@pof-std/story-engine/gameValidate";
import { bend, choice } from "../../../../standard/packages/story-engine/test/fixtures/game.clean";

it("does not report choices as equivalent when their writes leave different flag values", () => {
  const deposit = { flag: "coins", op: "add", value: 2 } as const;
  const empty = { flag: "coins", op: "set", value: 0 } as const;
  const game = bend("s-2", (screen) => ({
    ...screen,
    choices: [
      choice("empty-then-deposit", "s-4", { sets: [empty, deposit] }),
      choice("deposit-then-empty", "s-4", { sets: [deposit, empty] }),
    ],
  }));

  expect(validateGame(game)).not.toContainEqual(expect.objectContaining({
    kind: "false-choice",
    screenId: "s-2",
  }));
});
