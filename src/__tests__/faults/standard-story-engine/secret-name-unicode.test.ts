import { expect, it } from "vitest";

import type { Game } from "@pof-std/story-engine/game";
import { validateGame } from "@pof-std/story-engine/gameValidate";
import { DATE, bendDate } from "../../../../standard/packages/story-engine/test/fixtures/game.date";

it("reports a sealed name in open dialogue when its accent uses combining characters", () => {
  const alias = "\u0160\u00e1rka";
  const sealed: Game = {
    ...DATE,
    roles: DATE.roles.map((role) => role.heart === undefined ? role : {
      ...role,
      heart: {
        ...role.heart,
        secrets: [{ text: `She signed the letter as ${alias}.`, secret: true }],
      },
    }),
  };
  const game = bendDate("s-2", (screen) => ({
    ...screen,
    lines: [{ id: "letter", roleId: "ada", text: `The signature reads ${alias.normalize("NFD")}.`, takes: [] }],
  }), sealed);

  expect(validateGame(game)).toContainEqual(expect.objectContaining({
    kind: "secret-in-open-text",
    screenId: "s-2",
    message: expect.stringContaining(alias),
  }));
});
