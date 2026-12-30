/** Shared constants: the one place for values more than one part uses. */

/** Standardized z-index scale — prevents stacking-context collisions across components. */
export const Z_INDEX = {
  /** Modal: above everything a page can hold */
  modal: 60,
  /** The shared Tooltip: a control inside a modal can have one */
  tooltip: 70,
} as const;

/** Safe window.location.origin accessor for SSR / client contexts. */
export function getAppOrigin(): string {
  if (typeof window !== 'undefined') return window.location.origin;
  // Server-side: derive from env or default to localhost on the configured port
  const port = process.env.PORT || '3000';
  return `http://localhost:${port}`;
}

/**
 * Derive the app origin from an incoming request's Host header.
 * Use this in API route handlers where the request is available.
 */
export function getOriginFromRequest(request: { headers: { get(name: string): string | null } }): string {
  const host = request.headers.get('host');
  if (host) {
    const proto = request.headers.get('x-forwarded-proto') || 'http';
    return `${proto}://${host}`;
  }
  return getAppOrigin();
}

/** Standardized UI timing constants (ms). */
export const UI_TIMEOUTS = {
  /** Duration to show "Copied!" feedback before resetting. */
  copyFeedback: 1500,
  /** Toast / snackbar auto-dismiss duration. */
  toast: 3000,
  /** After the Hall brings up the next item by itself, how long Confirm ignores a press still meant for the last one. */
  arrivalGuard: 500,
  /** Dev inspector: how long the "copied" confirmation shows (dev-only tool). */
  devInspectorCopied: 1800,
  /** Dev inspector: how long nav mode waits for a pick before switching itself off (dev-only tool). */
  devInspectorNavIdle: 2000,
  /** How long ffmpeg may take for the still of a video before the page shows a mark instead. */
  videoStill: 20_000,
  /** How long a page keeps the graphics it draws small pictures of 3D models with, after the last one. */
  modelStillKept: 10_000,
  /** Interval the GTAI Voice room re-reads its queue and the open line while visible, so
   *  takes the `/gta --voice` CLI generates appear without a click. */
  voiceRoomPoll: 5000,
  /** Interval the /story Orrery polls a background walker job (`GET /api/story/walk/:jobId`).
   *  A 10k-node walk finishes in seconds, so the progress bar needs sub-second
   *  ticks to read as progress rather than a jump. */
  storyWalkPoll: 750,
  /** How long the pointer rests on a name of a board before its tip stands over the names around it. */
  nameTipRest: 450,
  /** Debounce before persisting a free-text / numeric field edit (audio scene
   *  description, per-zone soundscape text, audio settings) — one write per
   *  typing pause instead of one per keystroke. */
  textEditDebounce: 400,
  /** Hard ceiling on a single CLI child-process run before it's force-killed
   *  (runaway-process guard, 100 min). The user-facing timeout message derives
   *  its minute count from this value so the two never drift. */
  cliExecutionTimeout: 100 * 60 * 1000,
  /** Keepalive comment interval on SSE streams, so proxies and browsers do not time them out. */
  sseKeepalive: 30_000,
  /** Longest the Hall waits for the reply to an answer (or its page token) before it says that none came. */
  floorWriteReply: 30_000,
  /** Floor Plan: how often what waits in one of the other games is counted again (one game per tick, in turn). */
  floorOtherGameCount: 30_000,
  /** Longest a CLI's sign-in status may take before the Hall says it could not be checked. */
  councilCliCheck: 10_000,
  /** How long a device's request to be let in stands before it is forgotten. */
  deviceRequestLife: 3 * 60 * 1000,
  /** After the owner allows a device, how long it has to fetch its credential at the least. */
  deviceClaimWindow: 60_000,
  /** How often a page looks for a device that asks, and a device that asked looks for the answer. */
  devicePoll: 3000,
  /** An approved device that was not used for this long has to ask again. */
  deviceIdleExpiry: 90 * 24 * 60 * 60 * 1000,
  /** The last use of an approved device is written at most this often. */
  deviceSeenEvery: 60_000,
  /** How often the Hall recounts how long a council seat or a thought's part has been working. */
  hallClockTick: 30_000,
  /** How long after a server start the first safe copy of the database is made, so the start does not wait for it. */
  copyStartDelay: 5000,
  /** How often a running Poof looks whether a day has passed since the last safe copy. */
  copyCheckInterval: 60 * 60 * 1000,
  /** The age of the newest safe copy at which a running Poof makes another. */
  copyMaxAge: 24 * 60 * 60 * 1000,
  /** How often a running thought's Poof writes that it still runs it. */
  thoughtOwnerBeat: 60_000,
  /** How long a thought's session may still close by itself once the owner has answered the part it handed in. */
  thoughtCloseGrace: 5_000,
  /** After this long without that, another Poof takes the thought for dead even if the process id looks alive. */
  thoughtOwnerStale: 5 * 60_000,
  /** How often a thought that waits for another one's merge into the same game looks again. */
  mergeLockPoll: 500,
  /** How long after a thought ended its work folder (when nothing in it is unsaved) and its logs are cleared. */
  thoughtKeepEnded: 14 * 24 * 60 * 60 * 1000,
  /** The age at which a restore's lock no longer counts, whatever program has its process id now. */
  restoreLockStale: 2 * 60_000,
  /** Floor Plan: after this long a layer that is still being read says it is slow and offers to ask again. */
  floorReadSlow: 8000,
  /**
   * The longest one Floor Plan read (headers and body) may take. Generous on purpose: `next dev` compiles a route on
   * its first use, a large game reads slowly, and a browser queues a read behind five others. Only a read that will
   * never answer should end here.
   */
  floorReadReply: 60_000,
} as const;
