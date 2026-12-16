import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { gameDocument, gameJson, newGame, parseGame } from "../src/game.schema.ts";
import { DECISION_GAME_FORMAT, type Game } from "../src/game.ts";
import { choose, follow, hereOf, offered, startWalk, takenOn, type Walk } from "../src/gamePlay.ts";
import { validateGame } from "../src/gameValidate.ts";
import { CLEAN } from "./fixtures/game.clean.ts";

// THE FORMAT KEY (PoF Standard WP-S1, not in Gravitone): a game document names `format: "pof.decision-game/1"`. A
// document without it is read as version 1 and the read says so; any other value is refused; every writer emits it.
// And the night-clerk fixture, read through the door and walked to an ending by the engine's own walk functions.

const NIGHT_CLERK: unknown = JSON.parse(readFileSync(new URL("../fixtures/night-clerk/game.json", import.meta.url), "utf8"));

describe("the format key", () => {
  it("is the constant the Standard names", () => expect(DECISION_GAME_FORMAT).toBe("pof.decision-game/1"));

  it("reads a document that names version 1, with no upgrade marker", () => {
    const r = parseGame({ ...structuredClone(CLEAN), format: DECISION_GAME_FORMAT });
    expect(r.ok).toBe(true);
    expect("upgradedFrom" in r).toBe(false);
    if (r.ok) expect(r.value.format).toBe(DECISION_GAME_FORMAT);
  });

  it("reads a document without the key as version 1 and marks it upgraded from unversioned", () => {
    expect("format" in CLEAN).toBe(false);
    const r = parseGame(structuredClone(CLEAN));
    expect(r.ok).toBe(true);
    expect(r.upgradedFrom).toBe("unversioned");
    if (r.ok) expect(r.value).toEqual({ ...CLEAN, format: DECISION_GAME_FORMAT });
  });

  it("refuses any other format with an issue that names the key, the value and the one it reads", () => {
    for (const format of ["pof.decision-game/2", "gravitone.game/1", "", 1, null]) {
      const r = parseGame({ ...structuredClone(CLEAN), format });
      expect(r.ok, `format ${JSON.stringify(format)}`).toBe(false);
      expect(r.upgradedFrom).toBeUndefined();
      if (!r.ok) {
        expect(r.error.code).toBe("invalid");
        expect(r.error.message).toContain("game: format:");
        expect(r.error.message).toContain(JSON.stringify(format));
        expect(r.error.message).toContain(DECISION_GAME_FORMAT);
      }
    }
  });

  it("refuses a format key set to undefined in code like any other value that is not version 1", () => {
    const r = parseGame({ ...structuredClone(CLEAN), format: undefined });
    expect(r.ok).toBe(false);
  });

  it("writes the key first from every writer, over a game that had none", () => {
    const doc = gameDocument(CLEAN);
    expect(Object.keys(doc)[0]).toBe("format");
    expect(doc.format).toBe(DECISION_GAME_FORMAT);
    const text = gameJson(CLEAN);
    expect(JSON.parse(text)).toEqual({ ...CLEAN, format: DECISION_GAME_FORMAT });
    expect(text.startsWith(`{\n  "format": "${DECISION_GAME_FORMAT}",`)).toBe(true);
    const fresh = newGame("fresh-game", "Fresh", "2026-12-16T10:00:00.000Z");
    expect(fresh.format).toBe(DECISION_GAME_FORMAT);
    const back = parseGame(JSON.parse(gameJson(fresh)));
    expect(back).toEqual({ ok: true, value: fresh });
  });
});

describe("the night-clerk fixture", () => {
  it("is an unversioned document the door reads as version 1, with no defect a walk could fall into", () => {
    const r = parseGame(NIGHT_CLERK);
    if (!r.ok) throw new Error(r.error.message);
    expect(r.upgradedFrom).toBe("unversioned");
    expect(r.value.format).toBe(DECISION_GAME_FORMAT);
    const stops = new Set(["orphan", "ending-unreachable", "leads-nowhere", "dead-end", "missing-target"]);
    expect(validateGame(r.value).filter((f) => stops.has(f.kind))).toEqual([]);
  });

  it("walks from its start to an ending with the engine's own walk functions", () => {
    const r = parseGame(NIGHT_CLERK);
    if (!r.ok) throw new Error(r.error.message);
    const g: Game = r.value;
    let w: Walk | undefined = startWalk(g);
    expect(w).toBeDefined();
    if (w === undefined) return;
    const visited: string[] = [];
    for (let i = 0; i < 200; i++) {
      const here = hereOf(w);
      if (here === undefined) break;
      visited.push(here.screen);
      const screen = g.screens.find((s) => s.id === here.screen);
      if (screen === undefined || screen.ending !== undefined) break;
      const open = offered(screen, here.flags, takenOn(w));
      const next: Walk = open[0] !== undefined ? choose(g, w, open[0].id) : follow(g, w);
      expect(next, `the walk is stuck on ${here.screen}`).not.toBe(w);
      w = next;
    }
    const last = hereOf(w);
    const end = g.screens.find((s) => s.id === last?.screen);
    expect(visited[0]).toBe(g.start);
    expect(end?.ending, `the walk ended on ${last?.screen ?? "nothing"} after ${visited.join(" > ")}`).toBeDefined();
  });
});
