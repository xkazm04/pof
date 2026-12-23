import { afterEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_PREFS, emptyProfile, type GameSave, type Profile } from "@pof-std/story-engine/gameSave";

import { browserStore, type Kept, type SaveStore } from "../src/state/store.ts";
import { memoryIdb } from "./memoryIdb.ts";

// WHAT THE BROWSER KEEPS (src/state/store.ts `browserStore`), over a database in memory (./memoryIdb.ts).

const SLUG = "night-pier";
const save = (slot: string, screenId = "s-101"): GameSave => ({
  v: 1, slug: SLUG, rev: "2026-12-01T00:00:00.000Z", slot, at: "2026-12-02T00:00:00.000Z", playMs: 1200, screenId, play: { walk: [{ screen: screenId, flags: {} }], future: [] },
});
const seen = (screens: readonly string[]): Profile => ({ ...emptyProfile(SLUG), screens });
const kept = async (s: SaveStore, slug = SLUG): Promise<Kept> => {
  const r = await s.read(slug);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
};
/** Written by a player of a later version. */
const NEWER = { ...seen(["s-900"]), v: 2, mood: "a key this player does not know" };

afterEach(() => void vi.useRealTimers());

describe("the browser's store", () => {
  it("starts empty, and gives back what was put: saves, what was seen, the settings", async () => {
    const s = browserStore(memoryIdb().factory);
    expect(await kept(s)).toEqual({ saves: [], profile: emptyProfile(SLUG), prefs: DEFAULT_PREFS, refused: [] });
    expect(await s.putSaves([save("1"), save("auto-1")], seen(["s-101"]))).toEqual({ ok: true, value: true });
    expect(await s.putPrefs({ ...DEFAULT_PREFS, textSpeed: 0 })).toEqual({ ok: true, value: true });
    const now = await kept(s);
    expect(now.saves).toEqual([save("1"), save("auto-1")]);
    expect(now.profile.screens).toEqual(["s-101"]);
    expect(now.prefs.textSpeed).toBe(0);
    // Another game of the same page has its own saves and the same settings.
    expect(await kept(s, "other")).toMatchObject({ saves: [], profile: { screens: [] }, prefs: { textSpeed: 0 } });
  });

  it("puts a slot again in its place", async () => {
    const s = browserStore(memoryIdb().factory);
    await s.putSaves([save("1", "s-101")]);
    await s.putSaves([save("1", "s-102")]);
    expect((await kept(s)).saves.map((x) => x.screenId)).toEqual(["s-102"]);
  });

  it("keeps all of a write or none of it", async () => {
    const idb = memoryIdb();
    const s = browserStore(idb.factory);
    await kept(s);
    idb.plant("profiles", SLUG, NEWER);
    const r = await s.putSaves([save("1")], seen(["s-101"]));
    expect(!r.ok && r.error.message).toContain("newer version");
    expect((await kept(s)).saves).toEqual([]);
  });

  it("tells of a newer player's record and never writes over it", async () => {
    const idb = memoryIdb();
    const s = browserStore(idb.factory);
    await s.putSaves([save("1")]);
    idb.plant("saves", [SLUG, "2"], { ...save("2"), v: 2 });
    idb.plant("profiles", SLUG, NEWER);
    const now = await kept(s);
    expect(now.saves.map((x) => x.slot)).toEqual(["1"]);
    expect(now.refused).toHaveLength(2);
    expect(now.refused[0]).toMatchObject({ slot: "2" });
    expect((await s.mergeProfile(seen(["s-101"]))).ok).toBe(false);
    expect(idb.raw("profiles", SLUG)).toEqual(NEWER);
  });

  it("two tabs that write at once keep what both have seen", async () => {
    const idb = memoryIdb();
    const [a, b] = [browserStore(idb.factory), browserStore(idb.factory)];
    await Promise.all([a.mergeProfile(seen(["s-101", "s-102"])), b.mergeProfile(seen(["s-102", "s-103"])), a.putSaves([save("1")], seen(["s-104"]))]);
    expect([...(await kept(b)).profile.screens].sort()).toEqual(["s-101", "s-102", "s-103", "s-104"]);
  });

  it("answers in the browser's words when storage is off, and tries again the next time", async () => {
    const idb = memoryIdb();
    let off = true;
    const s = browserStore(() => {
      if (off) throw new DOMException("The operation is insecure.", "SecurityError");
      return idb.factory();
    });
    const r = await s.putSaves([save("1")]);
    expect(!r.ok && r.error).toMatchObject({ code: "unavailable", message: "SecurityError: The operation is insecure." });
    off = false;
    expect((await s.putSaves([save("1")])).ok).toBe(true);
  });

  it("does not wait for ever for a browser that never answers", async () => {
    vi.useFakeTimers();
    const s = browserStore(() => ({ open: () => ({}) }) as unknown as IDBFactory);
    const r = s.read(SLUG);
    await vi.advanceTimersByTimeAsync(4000);
    expect(await r).toMatchObject({ ok: false, error: { message: "the browser's storage did not answer" } });
  });

  it("lets go when another tab needs the database, and opens it again when asked", async () => {
    const idb = memoryIdb();
    const s = browserStore(idb.factory);
    await s.putSaves([save("1")]);
    idb.connections[0]?.onversionchange?.();
    expect(idb.connections[0]?.closed).toBe(true);
    expect((await kept(s)).saves.map((x) => x.slot)).toEqual(["1"]);
    expect(idb.connections).toHaveLength(2);
  });
});
