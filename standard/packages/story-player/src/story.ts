import type { Assign } from "@pof-std/story-engine/game";
import { hereOf, type Step } from "@pof-std/story-engine/gamePlay";
import { playedTake } from "@pof-std/story-engine/gameRoom";
import { advance, back, choose, forward, movesAhead, type Play } from "@pof-std/story-engine/gameRun";
import { DEFAULT_PREFS, emptyProfile } from "@pof-std/story-engine/gameSave";

import { askShown, leaving } from "./date/said.ts";
import { coverOf, standing, type PlayerGame } from "./game.ts";
import { roleLevel } from "./shell/prefs.ts";
import { rollFor } from "./hud/checks.ts";
import { cuesFor, lineCues, reducedMotion, type How, type ScreenCues } from "./stage/cues.ts";
import { preloadFrom } from "./stage/preload.ts";
import { atRest, choicesAt, skipBeat } from "./state/moves.ts";
import type { PlayerState, Sound, Where } from "./state/state.ts";
import { readingMs, Waits, waitsForVoice } from "./state/waits.ts";

// THE STORY BEING TOLD (spark game-engine WP-B2): one position, and what moves it - a press, a choice, back and forward, skip,
// auto-play, a timed choice running out - with its sound and its cues. ./player.ts puts the pages and the saves around it.
//
// TIME RUNS WITH THE STORY (./state/waits.ts): a menu, a question, a hidden tab or hidden words stop the reveal, auto-play and
// a timed choice where they stand.

const NO_CUES: ScreenCues = { weather: "none", mood: "none", motion: "still", enter: "cut" };
/** After a take's end, before auto-play goes on; one beat of skip; and how long choices stand before a press takes one, so
 *  the press meant for the last line does not choose. */
export const PACE = { tail: 500, skip: 60, choice: 300 } as const;

export type StoryOptions = {
  readonly game: PlayerGame;
  /** Where it opens in the story; absent = the title page. */
  readonly from?: Play;
  readonly now?: () => number;
  /** Fetch a picture ahead. */
  readonly warm?: (blobSha: string) => void;
};

/** (spark dating-sim) Where a way on lands, given where the engine took it (`from` itself when it named a screen the game
 *  lacks): the live world's write-ahead (./world/divert.ts). `choiceId` and `moves` are absent for a route. */
export type Landing = (from: Play, next: Play, choiceId?: string, moves?: readonly Assign[]) => Play;

export abstract class Story {
  protected s: PlayerState;
  private readonly subs = new Set<() => void>();
  protected readonly now: () => number;
  private readonly warm: (sha: string) => void;
  protected readonly waits: Waits;
  protected sound: Sound | undefined;
  /** The lines read before, for skip. */
  protected seen = new Set<string>();
  protected system = false;
  protected live = false;
  private voiceOver = true;
  private readOver = false;
  private restSince = 0;
  /** A live talk stands where the choices would: their clock waits for it. */
  private talks = false;
  private played = { ms: 0, since: 0, on: false };
  protected landing: Landing | undefined;

  constructor(o: StoryOptions) {
    this.now = o.now ?? (() => Date.now());
    this.warm = o.warm ?? (() => undefined);
    this.waits = new Waits(this.now);
    this.s = {
      ready: false,
      game: o.game,
      stack: [o.from === undefined ? "title" : "play"],
      replay: false,
      how: "load",
      arrived: 0,
      moved: 0,
      cues: NO_CUES,
      full: true,
      skipping: false,
      away: false,
      bare: false,
      prefs: DEFAULT_PREFS,
      still: false,
      profile: emptyProfile(o.game.slug),
      saves: [],
      unread: [],
      runs: {},
      kept: 0,
      ...(o.from === undefined ? {} : { play: o.from }),
    };
  }

  /** The story stands somewhere new: it is seen, and kept. */
  protected abstract keep(p: Play, how: How, arrived: boolean): void;
  /** A scene played again is over. */
  protected abstract endReplay(): void;

  /* ── what React reads ─────────────────────────────────────────────────── */

  readonly snapshot = (): PlayerState => this.s;
  readonly subscribe = (fn: () => void): (() => void) => {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  };
  get page(): Where {
    return this.s.stack.at(-1) ?? "title";
  }

  /** `drop` names keys to leave out: absent is a key omitted. */
  protected set(next: Partial<PlayerState>, ...drop: readonly ("beat" | "timed" | "ask" | "told" | "trouble" | "play")[]): void {
    const s: { -readonly [K in keyof PlayerState]: PlayerState[K] } = { ...this.s, ...next };
    for (const k of drop) delete s[k];
    this.s = s;
    this.pace();
    for (const fn of [...this.subs]) fn();
  }

  /** Time runs while the story itself is on the glass. */
  protected pace(): void {
    const on = this.live && this.s.ready && !this.s.away && this.page === "play" && this.s.ask === undefined && this.s.told === undefined && !this.s.bare;
    this.waits.run(on && !this.talks);
    const counting = on && !this.s.replay;
    if (counting === this.played.on) return;
    this.played = { ms: this.playMs, since: this.now(), on: counting };
  }
  /** A clock set back while the story runs adds nothing, and never takes away what was played: a save says no less than 0. */
  protected get playMs(): number {
    return this.played.ms + (this.played.on ? Math.max(0, this.now() - this.played.since) : 0);
  }
  protected clock(ms: number): void {
    this.played = { ms, since: this.now(), on: this.played.on };
  }

  /** The tab is seen, or not. */
  show(shown: boolean): void {
    if (this.s.away === shown) this.set({ away: !shown });
  }
  /** A live talk is up, or over. A timed choice counts from the choices appearing, and under a talk they have not. */
  talk(on: boolean): void {
    this.talks = on;
    this.pace();
  }
  /** What the device asks for; the player's own word goes before it. */
  systemStill(on: boolean): void {
    this.system = on;
    this.restage();
  }
  /** A press anywhere: the browser lets sound start. */
  wake(): void {
    this.sound?.unlock();
  }

  /* ── on the stage ─────────────────────────────────────────────────────── */

  protected tune(): void {
    if (this.page === "title" || this.s.play === undefined) {
      const cover = coverOf(this.s.game);
      this.sound?.music(cover === undefined ? undefined : cuesFor(this.s.game, undefined, { screen: cover.id, flags: {} }, "load").music);
    } else this.sound?.music(this.s.cues.music);
  }
  protected restage(): void {
    const still = reducedMotion(this.s.prefs, this.system);
    const here = this.s.play === undefined ? undefined : hereOf(this.s.play.walk);
    this.set({ still, ...(here === undefined ? {} : { cues: cuesFor(this.s.game, undefined, here, "load", still) }) });
  }

  /** Stand at `play`. */
  protected go(play: Play, how: How, o: { readonly arrive?: boolean; /** It is only being put back up: nothing to keep. */ readonly keep?: false; readonly stack?: readonly Where[]; readonly skipping?: boolean } = {}): void {
    const g = this.s.game;
    const was: Step | undefined = this.s.play === undefined ? undefined : hereOf(this.s.play.walk);
    const here = standing(g, play);
    if (here === undefined) return;
    const arrived = o.arrive === true || was !== here.step;
    const still = this.s.still;
    const line = here.line;
    const lc = line === undefined ? {} : lineCues(g, line, how, still);
    const cues = arrived ? cuesFor(g, was === here.step ? undefined : was, here.step, how, still) : this.s.cues;
    const take = line === undefined || how !== "play" ? undefined : playedTake(line);
    const heard = take !== undefined && take.dry !== true && this.hears(line?.roleId);
    const cps = this.s.prefs.textSpeed;
    const full = line === undefined || how !== "play" || heard || cps === 0;
    for (const w of ["reveal", "read", "tail", "timer", "skip"]) this.waits.drop(w);
    this.voiceOver = !heard;
    this.readOver = false;
    const atChoices = line === undefined && here.screen.ending === undefined;
    if (line === undefined) this.restSince = this.now();
    const timer = atChoices && !this.s.replay && !this.s.prefs.noTimeLimit ? here.screen.timer : undefined;
    this.set(
      { play, how, cues, full, skipping: o.skipping ?? false, arrived: this.s.arrived + (arrived ? 1 : 0), moved: this.s.moved + 1, ...(lc.beat === undefined ? {} : { beat: lc.beat }), ...(timer === undefined ? {} : { timed: timer.seconds }), ...(o.stack === undefined ? {} : { stack: o.stack }) },
      ...(lc.beat === undefined ? (["beat"] as const) : []),
      ...(timer === undefined ? (["timed"] as const) : []),
    );
    if (arrived) {
      this.sound?.music(cues.music);
      if (cues.sfx !== undefined) this.sound?.sfx(cues.sfx);
      const ahead = preloadFrom(g, play);
      for (const sha of ahead.pictures) this.warm(sha);
      for (const sha of ahead.voices) void this.sound?.warm(sha, "voice");
    }
    if (lc.sfx !== undefined) this.sound?.sfx(lc.sfx);
    if (take !== undefined && take.dry !== true && this.sound !== undefined) this.speak(take.blobSha, line?.roleId);
    else this.sound?.quiet();
    if (line !== undefined) {
      if (!full) this.waits.after("reveal", (line.text.length / cps) * 1000, () => this.reveal());
      this.waits.after("read", readingMs(line.text, this.s.prefs.autoSpeed), () => {
        this.readOver = true;
        this.follow();
      });
    }
    if (timer !== undefined) this.waits.after("timer", timer.seconds * 1000, () => this.take(timer.choiceId));
    if (o.keep !== false && !this.s.replay) this.keep(play, how, arrived);
  }

  private hears(roleId: string | undefined): boolean {
    const v = this.s.prefs.volumes;
    return this.sound !== undefined && this.sound.state() !== "locked" && this.sound.state() !== "closed" && v.main * v.voice * roleLevel(this.s.prefs, roleId) > 0;
  }
  private speak(sha: string, roleId: string | undefined): void {
    const at = this.s.moved;
    void this.sound?.voice(sha, roleId).then((end) => {
      if (this.s.moved !== at || end === "stopped") return;
      this.waits.after("tail", PACE.tail, () => {
        this.voiceOver = true;
        this.follow();
      });
    });
  }
  private reveal(): void {
    this.waits.drop("reveal");
    this.set({ full: true });
    this.follow();
  }
  /** Auto-play goes on once the line is whole, read, and spoken. */
  protected follow(): void {
    const p = this.s.play;
    if (!this.s.prefs.auto || p === undefined || !this.s.full || !this.readOver || !(this.voiceOver || !this.hears(standing(this.s.game, p)?.line?.roleId) || !waitsForVoice(this.s.prefs)) || this.page !== "play") return;
    if (!atRest(this.s.game, p)) this.onward(p);
  }

  /* ── the story's acts ─────────────────────────────────────────────────── */

  private onward(p: Play): void {
    const here = standing(this.s.game, p);
    if (this.s.replay && here !== undefined && p.line >= here.lines.length - 1) return this.endReplay();
    const went = advance(this.s.game, p);
    const next = this.landing?.(p, went) ?? went;
    if (next !== p) this.go(next, "play");
  }
  /** One press: the words come back, skip stops, the line completes, the story moves on. */
  press(): void {
    const p = this.s.play;
    if (this.s.bare) return this.set({ bare: false });
    if (this.s.skipping) return this.unskip();
    if (p === undefined || this.page !== "play") return;
    if (!this.s.full) return this.reveal();
    this.onward(p);
  }
  /** Whether what came up after the last line has stood long enough to be pressed: a press that lands as it comes up was
   *  meant for that line. A clock set back since does not shut the choices until it has caught up. */
  get ripe(): boolean {
    const stood = this.now() - this.restSince;
    return stood < 0 || stood >= PACE.choice;
  }
  /** `moves`: a heart talk's admitted moves (../date/heart.ts `leavingSets`), riding the step that leaves the screen. */
  choose(id: string, moves?: readonly Assign[]): void {
    if (this.ripe) this.take(id, moves);
  }
  private take(asked: string, moves?: readonly Assign[]): void {
    const p = this.s.play;
    const here = standing(this.s.game, p);
    if (p === undefined || this.page !== "play" || this.s.replay || here?.line !== undefined) return;
    // On the ask of a heart game the way on is the engine's verdict, however it was asked for: a press, a key or the clock.
    const [id] = leaving(this.s.game, here, undefined, asked);
    // A checked choice rolls here, once; the roll is kept on the walk, so a reload, back and forward never roll again.
    // The moves of the talk that led on from here before back undid it ride again, unless a talk brings its own.
    const rode = moves ?? movesAhead(p, id);
    const chosen = choose(this.s.game, p, id, rollFor(this.s.game, p, id), rode);
    const next = this.landing?.(p, chosen, id, rode) ?? chosen;
    if (next !== p) this.go(next, "play");
  }
  /** The open choice at this number, from 1; on the ask, only the one that is offered. */
  chooseAt(n: number): void {
    const c = askShown(this.s.game, standing(this.s.game, this.s.play), choicesAt(this.s.game, this.s.play)).find((x) => x.key === n);
    if (c !== undefined) this.choose(c.id);
  }
  back(): void {
    const p = this.s.play;
    if (p === undefined || this.page !== "play") return;
    const was = back(this.s.game, p);
    if (was !== p) this.go(was, "back");
  }
  /** Along what back undid; with nothing to retrace, a press. */
  forward(): void {
    const p = this.s.play;
    if (p === undefined || this.page !== "play") return;
    if (p.future.length === 0) return this.press();
    const next = this.retraced(p, forward(this.s.game, p));
    if (next !== p) this.go(next, "back");
  }
  /** Where a step taken again lands, by the same word as the first time; what lies past it stays ahead. */
  private retraced(p: Play, next: Play): Play {
    const [way, ...future] = p.future;
    if (this.landing === undefined || way === undefined) return next;
    const id = standing(this.s.game, p)?.screen.choices.some((c) => c.id === way) === true ? way : undefined;
    const to = this.landing(p, next, id, id === undefined ? undefined : movesAhead(p, id));
    return to === next ? next : { ...to, future, ...(p.rolls === undefined ? {} : { rolls: p.rolls }), ...(p.moves === undefined ? {} : { moves: p.moves }), ...(p.lands === undefined ? {} : { lands: p.lands }) };
  }
  skip(): void {
    if (this.s.skipping) return this.unskip();
    if (this.page !== "play" || this.s.replay) return;
    this.set({ skipping: true, full: true });
    this.beat();
  }
  private unskip(): void {
    this.waits.drop("skip");
    this.set({ skipping: false });
  }
  private beat(): void {
    const p = this.s.play;
    if (p === undefined) return;
    const b = skipBeat(this.s.game, p, this.seen, this.s.prefs.skipUnseen, (next) => this.landing?.(p, next) ?? next);
    if (b.play === p) return this.unskip();
    this.go(b.play, b.fresh ? "play" : "skip", { skipping: !b.stop });
    if (!b.stop) this.waits.after("skip", PACE.skip, () => this.beat());
  }
  hideWords(): void {
    if (this.page !== "play") return;
    this.waits.drop("skip");
    this.set({ bare: !this.s.bare, skipping: false });
  }
  /** The voice stops for whatever opens over the story, and auto-play does not wait for it. */
  protected hush(): void {
    this.sound?.quiet();
    this.voiceOver = true;
  }
  /** The limit on choices was lifted or set while they may be up. */
  protected retime(): void {
    this.waits.drop("timer");
    const here = standing(this.s.game, this.s.play);
    const timer = here === undefined || here.line !== undefined || here.screen.ending !== undefined || this.s.replay || this.s.prefs.noTimeLimit ? undefined : here.screen.timer;
    if (timer === undefined) return this.set({}, "timed");
    this.set({ timed: timer.seconds });
    this.waits.after("timer", timer.seconds * 1000, () => this.take(timer.choiceId));
  }
}
