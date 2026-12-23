/**
 * Shared constants — single source of truth for values duplicated across the codebase.
 *
 * Re-exports MODULE_COLORS from chart-colors.ts for accent color access.
 */

export { MODULE_COLORS } from './chart-colors';

/** Standardized z-index scale — prevents stacking-context collisions across components. */
export const Z_INDEX = {
  /** Inline overlays: sticky headers, playhead cursors */
  overlay: 20,
  /** Backdrop layers: modal backdrops, side-panel scrims */
  backdrop: 30,
  /** Panels: slide-over panels, drawers, sidebars */
  panel: 40,
  /** Toast / snackbar: always above panels */
  toast: 50,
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

/**
 * Unified motion timing scale — re-exported from motion.ts (single source of truth).
 * Consumers can import MOTION from either '@/lib/constants' or '@/lib/motion'.
 */
import { DURATION } from './motion';
export { DURATION as MOTION } from './motion';

/** CLI-specific animation presets — consistent timing for terminal UI. */
export const CLI_ANIM = {
  /** Fast expand/collapse transitions (120ms). */
  fast: { duration: DURATION.fast, ease: DURATION.ease } as const,
  /** Medium state transitions (200ms). */
  medium: { duration: 0.2, ease: DURATION.ease } as const,
  /** Spring preset for drawer/panel animations. */
  spring: { type: 'spring' as const, stiffness: 300, damping: 30, mass: 0.8 },
} as const;

/** Standardized UI timing constants (ms). */
export const UI_TIMEOUTS = {
  /** How long an outbound notification webhook may take to answer before it counts as failed. */
  webhookReply: 10_000,
  /** Duration to show "Copied!" feedback before resetting. */
  copyFeedback: 1500,
  /** Toast / snackbar auto-dismiss duration. */
  toast: 3000,
  /** How long an inline error banner (e.g. the affix workbench's UE5 inject error) stays before it resets. */
  injectErrorBanner: 5000,
  /** After the Hall brings up the next item by itself, how long Confirm ignores a press still meant for the last one. */
  arrivalGuard: 500,
  /** Flash on a crafting-station button right after a craft runs. */
  craftFlash: 400,
  /** Glow on the synergy panel when a new synergy appears. */
  synergyGlow: 600,
  /** Microtask buffer to let synchronous store writes settle. */
  raceConditionBuffer: 50,
  /** Delay for terminal component to mount before dispatching events. */
  mountDelay: 100,
  /** Safety fallback: dispatch a CLI prompt anyway if the terminal never
   *  announces readiness (loud-failure backstop, not the normal path). */
  terminalReadyFallback: 5000,
  /** Max time the result handler waits for the callback POST before firing
   *  onTaskComplete anyway — bounds a hung POST so session.isRunning is always
   *  released (a ceiling; a healthy POST settles well within it). */
  callbackSettleMax: 10000,
  /** Flash duration after a checklist item completes. */
  completionFlash: 2000,
  /** Dev inspector: how long the "copied" confirmation shows (dev-only tool). */
  devInspectorCopied: 1800,
  /** Dev inspector: how long nav mode waits for a pick before switching itself off (dev-only tool). */
  devInspectorNavIdle: 2000,
  /** Delay between batch-queued checklist items. */
  batchItemDelay: 800,
  /** Watchdog interval: recover stuck batch state. */
  batchWatchdog: 3000,
  /** Polling interval for CLI-driven checklist completions. */
  pollInterval: 3000,
  /** Interval the forge polls a style-DNA distillation job. Distilling is N vision calls in
   *  series behind a deliberately generous ceiling, so this is a minutes-long watch, not a
   *  seconds-long one — a tight poll would only add load to the GPU doing the work. */
  styleDnaPoll: 4000,
  /** TTL of the shared /api/feature-matrix/all-statuses cache (useFeatureStatuses). */
  featureStatusTtl: 5000,
  /** TTL of the shared /api/feature-matrix/aggregate cache (useModuleAggregates). */
  moduleAggregateTtl: 5000,
  /** Interval the lab runner chip polls the drain lease status (suspend-gated). */
  runnerLeasePoll: 5000,
  /** Interval the GTAI Voice room re-reads its queue and the open line while visible (suspend-gated), so
   *  takes the `/gta --voice` CLI generates appear without a click. */
  voiceRoomPoll: 5000,
  /** Interval the /story Orrery polls a background walker job (`GET /api/story/walk/:jobId`,
   *  suspend-gated). A 10k-node walk finishes in seconds, so the progress bar needs sub-second
   *  ticks to read as progress rather than a jump. */
  storyWalkPoll: 750,
  /** Short settle time for DB writes before UI refresh. */
  dbSettle: 300,
  /** Debounce before the CLI input's anti-pattern prompt check fires (after the user stops typing). */
  antiPatternCheckDebounce: 600,
  /** Debounce before persisting an edited ability spec to /api/ability-spec. */
  specSaveDebounce: 600,
  /** Debounce before persisting a free-text / numeric field edit (audio scene
   *  description, per-zone soundscape text, audio settings) — one write per
   *  typing pause instead of one per keystroke. */
  textEditDebounce: 400,
  /** Heartbeat interval for long-running tasks. */
  heartbeatInterval: 2 * 60 * 1000,
  /** Interval to check for stuck/stale tasks. */
  stuckCheckInterval: 30 * 1000,
  /** Pause after a CLI run's stream drops before the tab asks the server whether the run
   *  is still live (runArbiter.ts) — a drop reconnects or ends from the server's answer. */
  streamReconnectDelay: 1000,
  /** A visible run's stream with no frame at all (heartbeats included) for this long is
   *  presumed half-open and the server is consulted — ~3x the stream route's 15 s heartbeat. */
  streamSilenceMax: 45 * 1000,
  /** Delay before starting the next queued task. */
  nextTaskDelay: 3000,
  /** Hard ceiling on a single CLI child-process run before it's force-killed
   *  (runaway-process guard, 100 min). The user-facing timeout message derives
   *  its minute count from this value so the two never drift. */
  cliExecutionTimeout: 100 * 60 * 1000,
  /** Default window awaitCallback() waits for a @@CALLBACK block before rejecting (5 min). */
  callbackAwaitTimeout: 5 * 60 * 1000,
  /** Window batch review gives ONE module's review run to emit its @@CALLBACK (10 min);
   *  a still-running run is aborted when it elapses (settleExecution, run-settle.ts). */
  batchReviewTimeout: 10 * 60 * 1000,
  /** A running task whose last heartbeat is older than this is treated as stale /
   *  timed-out (10 min). Shared by the task-registry route and its client. */
  taskTimeout: 10 * 60 * 1000,
  /** Lifetime of a task-registry record before cleanup evicts it (1 hour). */
  taskRecordTtl: 60 * 60 * 1000,
  /** Auto-submit delay after programmatic input fill. */
  autoSubmitDelay: 50,
  /** UE5 Remote Control health check interval. */
  ue5HealthCheck: 30_000,
  /** Keepalive comment interval on SSE streams, so proxies and browsers do not time them out. */
  sseKeepalive: 30_000,
  /** Base delay for UE5 reconnection attempts. */
  ue5ReconnectBase: 2_000,
  /** Maximum delay between reconnection attempts. */
  ue5ReconnectMax: 30_000,
  /** Timeout for individual UE5 HTTP requests. */
  ue5HttpTimeout: 10_000,
  /** Maximum time for a headless build process (10 min). */
  buildProcessTimeout: 600_000,
  /** Poll interval for the nightly-build scheduler status panel. */
  schedulePoll: 30_000,
  /** Cron tick interval that evaluates whether a scheduled build is due (1 min). */
  scheduleTick: 60_000,
  /** Poll interval for PoF Bridge health check. */
  pofHealthCheck: 10_000,
  /** Base delay for PoF Bridge reconnection attempts. */
  pofReconnectBase: 2_000,
  /** Maximum delay between PoF Bridge reconnection attempts. */
  pofReconnectMax: 30_000,
  /** Poll interval for manifest checksum change detection. */
  pofManifestPoll: 30_000,
  /** Interval the Snapshots tab reads back GET /pof/snapshot/diff after a capture ack
   *  (suspend-gated: a hidden pane stops reading). */
  pofSnapshotPoll: 1_500,
  /** Budget for one snapshot readback: past it the capture is reported as timed out,
   *  naming the presets no newer report covered. Captures load maps / PIE, so minutes. */
  pofSnapshotReadbackTimeout: 120_000,
  /** Timeout for individual PoF Bridge HTTP requests. */
  pofHttpTimeout: 15_000,
  /** Idle timeout before voice connection auto-disconnects (2 minutes). */
  voiceIdleDisconnect: 2 * 60 * 1000,
  /** Ping/keepalive interval for UE5 WebSocket connection. */
  ue5WsPingInterval: 15_000,
  /** Base delay for UE5 WebSocket reconnection attempts. */
  ue5WsReconnectBase: 2_000,
  /** Maximum delay between UE5 WebSocket reconnection attempts. */
  ue5WsReconnectMax: 30_000,
  /** Blender MCP TCP operation timeout. */
  blenderTcpTimeout: 30_000,
  /** Blender connection health check interval. */
  blenderHealthCheck: 15_000,
  /** Base delay for Blender reconnection attempts. */
  blenderReconnectBase: 2_000,
  /** Maximum delay between Blender reconnection attempts. */
  blenderReconnectMax: 30_000,
  /** Polling interval for Blender generation jobs. */
  blenderGenPollInterval: 5_000,
  /** Debounce delay for viewport screenshot requests. */
  blenderScreenshotDebounce: 500,
  /** Blink interval for the terminal-variant ModuleHeader cursor. */
  cursorBlink: 500,
  /** Per-frame cadence for the Crash Time Machine auto-play replay. */
  crashReplayStep: 600,
  /** Interval between Experiment Lab job-status polls. The lab polls BEFORE it sleeps,
   *  so a run that dies at spawn surfaces on the first tick rather than one interval late. */
  experimentPoll: 5_000,
  /** Margin added to the server's OWN settle ceiling to form the client's poll budget.
   *  The settle ceiling bounds only the editor process; editor boot, screenshot write,
   *  abslog read, the vision-judge round-trip and the history write all sit outside it.
   *  The client waits ceiling + this, and says so when it gives up — it never invents a
   *  budget unrelated to what the server can possibly spend. */
  experimentBudgetMargin: 3 * 60 * 1000,
  /** How long a tab-title outcome ('(Failed)', '(Done)', ...) lingers once the tab is SEEN.
   *  A hidden tab holds the outcome indefinitely; this countdown starts on visibility. */
  tabOutcomeLinger: 4_000,
  /** Interval the Game home's lanes control room re-reads the lane runners (suspend-gated). The lanes
   *  commit and journal every few minutes, so a half-minute read is live enough without hammering git. */
  lanesPoll: 45_000,
  /** Interval the Decisions room re-reads its asks (suspend-gated): a lane may ask any minute, the owner is waiting. */
  decisionsPoll: 10_000,
  /** Interval the Combat lab re-reads the combat tables and arena telemetry (suspend-gated): the arena writes a session file every few minutes. */
  combatLabPoll: 20_000,
  /** Interval between PoF Bridge test-result polls (useTestRunner). */
  testPollInterval: 2_000,
  /** Longest a single PoF Bridge test is awaited before the runner gives up (useTestRunner). */
  testPollTimeout: 120_000,
  /** Debounce before the module checklist/progress auto-save POSTs to SQLite (ProjectModuleBridge). */
  progressAutoSave: 2_000,
  /** Longest the Hall waits for the reply to an answer (or its page token) before it says that none came. */
  floorWriteReply: 30_000,
} as const;

/**
 * Max entries retained in the per-session UE5 build-parse cache before the
 * oldest is evicted (LRU). A memory cap, not a timing value, so it lives
 * outside UI_TIMEOUTS.
 */
export const BUILD_PARSE_CACHE_MAX = 200;

/** Max task-history entries kept per module in moduleStore (most recent win). A memory cap, not a timing value. */
export const MODULE_HISTORY_CAP = 200;

/** Max scan findings kept per module in moduleStore (most recent win). */
export const MODULE_SCAN_FINDINGS_CAP = 100;
