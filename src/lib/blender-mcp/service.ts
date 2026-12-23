import net from 'net';
import { StringDecoder } from 'string_decoder';
import { ok, err, type Result } from '@/types/result';
import { logger } from '@/lib/logger';
import { UI_TIMEOUTS } from '@/lib/constants';
import type {
  BlenderCommand,
  BlenderConnection,
  BlenderResponse,
  SceneInfo,
  ObjectInfo,
  ExecuteOutput,
  AssetResult,
  AssetSource,
  ImportedObject,
  JobResult,
  JobStatusResult,
  GenerationProvider,
} from './types';
import { DEFAULT_BLENDER_HOST, DEFAULT_BLENDER_PORT } from './types';
import { parseReceipts, printedText } from '@/lib/blender-mcp/receipt';

/**
 * Hard ceiling on a single response's accumulated bytes. The wire protocol has
 * no length prefix, so a wedged/garbage addon response that never closes its
 * top-level JSON value would otherwise grow `buffer` without bound for the full
 * command timeout while stalling the serialized command chain. A legitimate
 * screenshot/asset payload is comfortably under a few MB (max_size 800 PNG is
 * tens–hundreds of KB), so 8MB fast-fails only true garbage while leaving every
 * normal large response untouched.
 */
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;

/**
 * Per-command-class receive timeouts. Cheap status/scene polls should fail fast
 * (a wedged poll behind which everything else is serialized must not hog the
 * chain for 30s), while downloads/imports/generation legitimately take longer.
 * The command type is available at the send site, so we classify off it and
 * fall back to the blanket `blenderTcpTimeout` for anything unlisted.
 */
const SHORT_COMMAND_TIMEOUT = 8_000;
const FAST_COMMANDS = new Set<string>([
  'get_scene_info',
  'get_object_info',
  'get_viewport_screenshot',
]);

/**
 * Per-provider Blender addon command names. Keeping the create/poll/import
 * verbs for each generation provider in one map makes the branching explicit
 * and means a new provider only touches this table.
 */
const PROVIDER_COMMANDS: Record<
  GenerationProvider,
  { create: string; poll: string; import: string }
> = {
  hyper3d: {
    create: 'create_rodin_job',
    poll: 'poll_rodin_job_status',
    import: 'import_generated_asset',
  },
  hunyuan3d: {
    create: 'create_hunyuan_job',
    poll: 'poll_hunyuan_job_status',
    import: 'import_generated_asset_hunyuan',
  },
};

const JOB_STATUS_WORDS: Record<string, JobStatusResult['status']> = {
  pending: 'pending',
  queued: 'pending',
  waiting: 'pending',
  submitted: 'pending',
  processing: 'processing',
  running: 'processing',
  started: 'processing',
  generating: 'processing',
  in_progress: 'processing',
  'in-progress': 'processing',
  completed: 'completed',
  complete: 'completed',
  done: 'completed',
  finished: 'completed',
  success: 'completed',
  succeeded: 'completed',
  failed: 'failed',
  failure: 'failed',
  error: 'failed',
  errored: 'failed',
  cancelled: 'failed',
  canceled: 'failed',
  timeout: 'failed',
  timed_out: 'failed',
};

/**
 * Fold whatever status word the addon relayed into the JobStatus union. A missing status is
 * `pending`; an unrecognised word is `processing` (never `completed`: a wrong guess must not
 * grade an unfinished job) and is logged so the vocabulary can be extended.
 */
function normalizeJobStatus(raw: unknown, provider: GenerationProvider): JobStatusResult['status'] {
  if (raw === undefined || raw === null) return 'pending';
  const known = JOB_STATUS_WORDS[String(raw).trim().toLowerCase()];
  if (known) return known;
  logger.warn(`[BlenderMCP] ${provider} poll returned unknown status "${String(raw).slice(0, 40)}"; treating as processing`);
  return 'processing';
}

/**
 * The addon answers a command whose handler failed with `status: 'success'` and
 * `result: { error: '...' }`. That is a failure: read as a result it became an "imported"
 * object named after the asset id. Null when the result carries no error text.
 */
function errorInResult(result: unknown): string | null {
  if (typeof result !== 'object' || result === null || Array.isArray(result)) return null;
  const { error } = result as { error?: unknown };
  return typeof error === 'string' && error.trim() !== '' ? error : null;
}

/** A finite 0-100 progress; anything non-numeric reads as 0. */
function normalizeJobProgress(raw: unknown): number {
  const n = typeof raw === 'number' || typeof raw === 'string' ? Number(raw) : NaN;
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, n));
}

class BlenderMCPService {
  private socket: net.Socket | null = null;
  /** The dial in progress. A newer connect() or a disconnect() drops it, and its late events change nothing. */
  private dialing: net.Socket | null = null;
  /**
   * Bumped on every teardown. Commands queued on the chain capture the epoch
   * at enqueue time and are DISCARDED if it changed before they run — without
   * this, entries queued behind a wedged command survive a disconnect and
   * execute against the next connection's socket (head-of-line stalls on
   * reconnect, plus a fresh cross-wire surface).
   */
  private epoch = 0;
  private connection: BlenderConnection = {
    host: DEFAULT_BLENDER_HOST,
    port: DEFAULT_BLENDER_PORT,
    connected: false,
  };

  // ── Connection ──────────────────────────────────────────────────────────

  async connect(
    host?: string,
    port?: number,
  ): Promise<Result<BlenderConnection, string>> {
    const h = host ?? DEFAULT_BLENDER_HOST;
    const p = port ?? DEFAULT_BLENDER_PORT;

    if (this.socket || this.dialing) {
      this.disconnect();
    }

    return new Promise((resolve) => {
      const socket = new net.Socket();
      this.dialing = socket;
      /** This socket still speaks for the connection: it is being dialled, or it is the live one. */
      const owns = () => this.dialing === socket || this.socket === socket;
      const timer = setTimeout(() => {
        if (owns()) {
          this.dialing = null;
          this.connection = { host: h, port: p, connected: false };
        }
        socket.destroy();
        resolve(err(`Connection to ${h}:${p} timed out`));
      }, UI_TIMEOUTS.blenderTcpTimeout);

      socket.connect(p, h, async () => {
        clearTimeout(timer);
        if (!owns()) {
          socket.destroy();
          resolve(err(`Connection to ${h}:${p} was replaced or cancelled`));
          return;
        }
        this.dialing = null;
        this.socket = socket;
        this.connection = { host: h, port: p, connected: true };

        // Health check — get scene info to verify addon is responsive
        const check = await this.getSceneInfo();
        if (!check.ok) {
          if (owns()) this.disconnect();
          resolve(
            err(`Connected but addon not responding: ${check.error}`),
          );
          return;
        }

        // The health check above IS a probe — stamp it so a page that loads
        // moments later can tell how fresh the "connected" verdict is.
        this.connection = {
          host: h,
          port: p,
          connected: true,
          lastProbeAt: Date.now(),
        };
        logger.info(`[BlenderMCP] Connected to Blender at ${h}:${p}`);
        resolve(ok(this.connection));
      });

      socket.on('error', (e) => {
        clearTimeout(timer);
        if (owns()) {
          this.dialing = null;
          this.connection = { host: h, port: p, connected: false };
        }
        resolve(err(`Connection failed: ${e.message}`));
      });

      socket.on('close', () => {
        clearTimeout(timer);
        resolve(err(`Connection to ${h}:${p} closed before it was ready`)); // no-op once settled
        if (!owns()) return;
        this.connection = { ...this.connection, connected: false };
        this.socket = null;
        this.dialing = null;
      });
    });
  }

  disconnect(): void {
    this.epoch++;
    // Fresh chain: a reconnect's health check must not queue behind stale
    // commands. Entries still on the old chain are epoch-discarded.
    this.commandChain = Promise.resolve();
    const open = [this.socket, this.dialing];
    this.socket = null;
    this.dialing = null;
    for (const s of open) s?.destroy();
    this.connection = { ...this.connection, connected: false };
  }

  /**
   * The cached view of the connection. Callers that need to KNOW the bridge is
   * alive must use `probe()` — this returns whatever the last real round-trip
   * left behind, which is stale the moment Blender quits, crashes, or the OS
   * tears the socket down without notifying us.
   */
  getStatus(): BlenderConnection {
    return { ...this.connection };
  }

  /**
   * Liveness probe — the honest answer to "is the bridge up?".
   *
   * `getStatus()` used to BE the whole of `action:'status'`, so the pill, the
   * wizard banner and every Produce gate in the app read a boolean no traffic
   * ever verified: a wedged addon kept every button enabled and only failed
   * 30s later, per dispatch. This sends a real `get_scene_info` and reports
   * what came back.
   *
   * Cost/safety notes:
   * - `get_scene_info` is in `FAST_COMMANDS`, so the probe's own budget is 8s,
   *   not the 30s blanket.
   * - It goes through `sendCommand`, i.e. it QUEUES on the serialized chain. It
   *   therefore cannot pre-empt a long user script, and it cannot be timed out
   *   by waiting for one either: the timer is created inside `sendCommandRaw`,
   *   which runs only after the chain hands over. Asserted in
   *   `service-probe.test.ts` ("does not time out while queued …").
   * - Concurrent probes collapse onto one in-flight request, so a probe stuck
   *   behind a slow script cannot stack up one queue entry per health tick.
   * - No traffic at all when we already believe we are disconnected: there is
   *   no socket to ask, and dialling is `connect()`'s job, not a probe's.
   */
  async probe(): Promise<BlenderConnection> {
    if (!this.socket || !this.connection.connected) return this.getStatus();
    if (this.probeInFlight) return this.probeInFlight;
    const run = this.runProbe();
    this.probeInFlight = run;
    try {
      return await run;
    } finally {
      if (this.probeInFlight === run) this.probeInFlight = null;
    }
  }

  private probeInFlight: Promise<BlenderConnection> | null = null;

  private async runProbe(): Promise<BlenderConnection> {
    const result = await this.sendCommand({ type: 'get_scene_info' });
    if (result.ok) {
      this.connection = {
        ...this.connection,
        connected: true,
        lastProbeAt: Date.now(),
        lastProbeError: undefined,
      };
      return this.getStatus();
    }
    // Record WHY before tearing down — `disconnect()` spreads the current
    // connection, so the reason survives and the UI can name the failure
    // instead of silently flipping a dot to grey.
    this.connection = {
      ...this.connection,
      connected: false,
      lastProbeAt: Date.now(),
      lastProbeError: result.error,
    };
    logger.warn(`[BlenderMCP] Liveness probe failed: ${result.error}`);
    // A socket we cannot get an answer out of is not a connection. Drop it so
    // queued work fails fast (epoch bump) rather than piling onto a dead link.
    this.disconnect();
    return this.getStatus();
  }

  // ── Low-level TCP send/receive ──────────────────────────────────────────

  /** Serializes socket I/O so only one command is ever outstanding at a time. */
  private commandChain: Promise<unknown> = Promise.resolve();

  /**
   * Serialize every command on the shared socket. The wire protocol has no
   * request/response correlation (no id, no length prefix), so two concurrent
   * callers would each attach a `data` listener to the same socket and whichever
   * parsed first could resolve with the *other* command's bytes. Chaining each
   * command after the previous one settles guarantees exactly one outstanding
   * request at a time, which makes the cross-wire impossible.
   */
  private sendCommand(
    command: BlenderCommand,
  ): Promise<Result<unknown, string>> {
    const epoch = this.epoch;
    const run = this.commandChain
      .catch(() => undefined)
      .then(() => {
        // The connection was torn down while this command sat in the queue —
        // running it now would target a different socket than the caller saw.
        if (epoch !== this.epoch) {
          return err('Connection was reset while this command was queued — retry');
        }
        return this.sendCommandRaw(command);
      });
    // Keep the chain alive regardless of this command's outcome.
    this.commandChain = run.catch(() => undefined);
    return run;
  }

  private sendCommandRaw(
    command: BlenderCommand,
  ): Promise<Result<unknown, string>> {
    return new Promise((resolve) => {
      if (!this.socket || !this.connection.connected) {
        resolve(err('Not connected to Blender'));
        return;
      }

      const socket = this.socket;
      let buffer = '';
      // One decoder per response: it holds the leading bytes of a multi-byte UTF-8
      // character split across two TCP chunks, where a per-chunk `toString` turned
      // each half into U+FFFD (an em dash in a raise message, an accented name).
      const decoder = new StringDecoder('utf8');
      let settled = false;

      // ── Incremental parse-readiness gate ──────────────────────────────────
      // The wire protocol has no length prefix, so a large response (e.g. a
      // base64 screenshot) arrives split across many TCP chunks. Re-running
      // JSON.parse on the full accumulated buffer for every chunk is O(n²) over
      // the payload. Instead we scan only the *newly arrived* bytes, tracking
      // structural brace/bracket depth (skipping anything inside JSON string
      // literals, honoring escapes). A complete top-level value is exactly when
      // depth returns to 0 after the first structural char, so we attempt
      // JSON.parse only then — turning the work into a single O(n) scan plus one
      // parse. This is purely a gate: it cannot accept an incomplete object
      // (depth would still be > 0) and cannot reject a complete one (depth hits
      // 0 precisely at the closing brace/bracket), so behavior is unchanged.
      let depth = 0;
      let inString = false;
      let escaped = false;
      let sawStructure = false;
      let scanPos = 0;
      // The ceiling is in BYTES; `buffer.length` counts UTF-16 units and undercounts multi-byte text.
      let receivedBytes = 0;
      const settle = (result: Result<unknown, string>) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        socket.removeListener('data', onData);
        socket.removeListener('close', onClose);
        socket.removeListener('error', onError);
        resolve(result);
      };

      // Cheap polls fail fast; downloads/imports/generation keep the blanket
      // timeout. Either way the buffer cap below provides the hard fast-fail
      // for a flood that never parses.
      const timeoutMs = FAST_COMMANDS.has(command.type)
        ? SHORT_COMMAND_TIMEOUT
        : UI_TIMEOUTS.blenderTcpTimeout;
      const timer = setTimeout(() => {
        // The single-threaded addon may still flush a LATE response for this
        // command; the protocol has no request id, so those bytes would parse
        // as the NEXT command's response — a permanent off-by-one desync.
        // Poison the connection: tear it down so the stale bytes die with the
        // socket, and queued commands fail fast (epoch bump) instead of
        // silently consuming wrong data.
        settle(err('Command timed out — connection reset to avoid response desync; reconnect to continue'));
        this.disconnect();
      }, timeoutMs);

      // A wedged in-flight command must not hold the queue for the full
      // timeout when the socket dies — fail it the moment the socket does.
      const onClose = () => settle(err('Connection closed while command was in flight'));
      const onError = (e: Error) => settle(err(`Socket error: ${e.message}`));

      const onData = (chunk: Buffer) => {
        buffer += decoder.write(chunk);
        receivedBytes += chunk.length;

        // Bounded receive buffer. A wedged/garbage response (never closes its
        // top-level value, so the brace-depth gate below never trips) would
        // otherwise grow `buffer` unbounded for the whole timeout while the
        // serialized command chain stalls behind it. Bail the moment we cross
        // the ceiling: settle + poison the connection so the runaway bytes die
        // with the socket instead of desyncing the next command. The cap is far
        // above any legitimate screenshot/asset payload, so valid large
        // responses are unaffected.
        if (receivedBytes > MAX_RESPONSE_BYTES) {
          settle(
            err(
              `Response exceeded ${MAX_RESPONSE_BYTES} bytes without a complete value — connection reset to avoid a wedged buffer; reconnect to continue`,
            ),
          );
          this.disconnect();
          return;
        }

        // Advance the structural scan over only the bytes we haven't seen yet.
        let ready = false;
        for (; scanPos < buffer.length; scanPos++) {
          const c = buffer[scanPos];
          if (inString) {
            if (escaped) escaped = false;
            else if (c === '\\') escaped = true;
            else if (c === '"') inString = false;
            continue;
          }
          if (c === '"') {
            inString = true;
          } else if (c === '{' || c === '[') {
            depth++;
            sawStructure = true;
          } else if (c === '}' || c === ']') {
            depth--;
            // Top-level value just closed — the buffer plausibly holds one
            // complete JSON object/array. Anything before the first structural
            // char (e.g. leading whitespace) leaves sawStructure false.
            if (depth === 0 && sawStructure) {
              ready = true;
              scanPos++; // include this char before breaking out
              break;
            }
          }
        }

        // Only attempt the (potentially expensive) parse once the structure is
        // balanced. An incomplete buffer never reaches depth 0, so we simply
        // wait for more data exactly as before — just without the wasted parse.
        if (!ready) return;
        try {
          const response: BlenderResponse = JSON.parse(buffer.slice(0, scanPos));
          if (response.status === 'error') {
            settle(err(response.message));
          } else {
            const failure = errorInResult(response.result);
            settle(failure === null ? ok(response.result) : err(failure));
          }
        } catch (e) {
          // The value is complete, so no later byte can make it valid (Python prints NaN and
          // Infinity as bare words). Waiting would hold the queue until the timeout and then
          // drop the connection. The command did run: say its outcome is unknown.
          const why = e instanceof Error ? e.message : String(e);
          settle(err(`Blender answered ${command.type} with a reply that is not valid JSON (${why}); it may have taken effect, so check the scene before you repeat it`));
        }
      };

      socket.on('data', onData);
      socket.on('close', onClose);
      socket.on('error', onError);

      const payload = JSON.stringify(command);
      socket.write(payload, 'utf-8', (writeErr) => {
        if (writeErr) {
          settle(err(`Write failed: ${writeErr.message}`));
        }
      });
    });
  }

  // ── Core tools ──────────────────────────────────────────────────────────

  async getSceneInfo(): Promise<Result<SceneInfo, string>> {
    const result = await this.sendCommand({ type: 'get_scene_info' });
    if (!result.ok) return result;
    return ok(result.data as SceneInfo);
  }

  async getObjectInfo(name: string): Promise<Result<ObjectInfo, string>> {
    const result = await this.sendCommand({
      type: 'get_object_info',
      params: { name },
    });
    if (!result.ok) return result;
    return ok(result.data as ObjectInfo);
  }

  async executeCode(code: string): Promise<Result<ExecuteOutput, string>> {
    if (!code.trim()) return err('Code cannot be empty');
    if (Buffer.byteLength(code, 'utf8') > 100_000) return err('Code exceeds 100KB limit');
    const result = await this.sendCommand({
      type: 'execute_code',
      params: { code },
    });
    if (!result.ok) return result;
    // Normalise BEFORE parsing: PoF's own shape is `{ output }`, the ahujasid
    // addon answers `{ executed, result }`. Stringifying the whole reply (the old
    // fallback for anything but `output`) quote-escaped every printed receipt.
    const data = result.data as Record<string, unknown> | null;
    const output = printedText(data) ?? JSON.stringify(data);
    return ok({ output, receipts: parseReceipts(output) });
  }

  async getViewportScreenshot(): Promise<Result<string, string>> {
    const result = await this.sendCommand({
      type: 'get_viewport_screenshot',
      params: { max_size: 800, format: 'png' },
    });
    if (!result.ok) return result;
    const data = result.data as Record<string, unknown>;
    return ok(
      typeof data?.screenshot === 'string' ? data.screenshot : '',
    );
  }

  // ── Response mapping helpers ────────────────────────────────────────────

  /** Map a raw addon response to an ImportedObject, falling back to an id. */
  private toImportedObject(raw: unknown, fallbackId: string): ImportedObject {
    const data = raw as Record<string, unknown>;
    return {
      objectName: String(data?.objectName ?? data?.name ?? fallbackId),
    };
  }

  /** Map a raw addon asset list to AssetResults stamped with their source. */
  private mapAssetResults(raw: unknown, source: AssetSource): AssetResult[] {
    if (!Array.isArray(raw)) return [];
    return (raw as Record<string, unknown>[]).map((a) => ({
      id: String(a.id ?? ''),
      name: String(a.name ?? ''),
      source,
      category: String(a.category ?? ''),
      thumbnailUrl: a.thumbnailUrl as string | undefined,
    }));
  }

  /** Send a job-creation command and map the response to a JobResult. */
  private async createJob(
    type: string,
    prompt: string,
  ): Promise<Result<JobResult, string>> {
    const result = await this.sendCommand({ type, params: { prompt } });
    if (!result.ok) return result;
    const data = result.data as Record<string, unknown>;
    const jobId = typeof data?.jobId === 'string' || typeof data?.jobId === 'number' ? String(data.jobId) : '';
    // No id = nothing to poll, import or ledger. Coercing it to '' filed every such job
    // under one empty key; name the gap instead (the provider may still have billed it).
    if (!jobId) {
      logger.warn(`[BlenderMCP] ${type} reply carried no jobId: ${JSON.stringify(data).slice(0, 200)}`);
      return err(`Blender addon accepted ${type} but returned no job id, so the job cannot be tracked`);
    }
    return ok({ jobId, status: 'pending' });
  }

  // ── Asset sourcing ──────────────────────────────────────────────────────

  async searchPolyHaven(
    query: string,
    category?: string,
  ): Promise<Result<AssetResult[], string>> {
    const params: Record<string, unknown> = { asset_type: 'all' };
    if (category) params.categories = category;
    if (query) params.search = query;
    const result = await this.sendCommand({
      type: 'search_polyhaven_assets',
      params,
    });
    if (!result.ok) return result;
    return ok(this.mapAssetResults(result.data, 'polyhaven'));
  }

  async downloadPolyHaven(
    assetId: string,
    resolution = '1k',
  ): Promise<Result<ImportedObject, string>> {
    const result = await this.sendCommand({
      type: 'download_polyhaven_asset',
      params: { asset_id: assetId, resolution },
    });
    if (!result.ok) return result;
    return ok(this.toImportedObject(result.data, assetId));
  }

  async searchSketchfab(
    query: string,
  ): Promise<Result<AssetResult[], string>> {
    const result = await this.sendCommand({
      type: 'search_sketchfab_models',
      params: { query, downloadable: true },
    });
    if (!result.ok) return result;
    return ok(this.mapAssetResults(result.data, 'sketchfab'));
  }

  async downloadSketchfab(
    modelId: string,
  ): Promise<Result<ImportedObject, string>> {
    const result = await this.sendCommand({
      type: 'download_sketchfab_model',
      params: { model_id: modelId },
    });
    if (!result.ok) return result;
    return ok(this.toImportedObject(result.data, modelId));
  }

  // ── Generation ──────────────────────────────────────────────────────────

  async generateHyper3D(
    prompt: string,
  ): Promise<Result<JobResult, string>> {
    return this.createJob(PROVIDER_COMMANDS.hyper3d.create, prompt);
  }

  async generateHunyuan3D(
    prompt: string,
  ): Promise<Result<JobResult, string>> {
    return this.createJob(PROVIDER_COMMANDS.hunyuan3d.create, prompt);
  }

  async pollJobStatus(
    jobId: string,
    provider: GenerationProvider,
  ): Promise<Result<JobStatusResult, string>> {
    const result = await this.sendCommand({
      type: PROVIDER_COMMANDS[provider].poll,
      params: { job_id: jobId },
    });
    if (!result.ok) return result;
    const data = result.data as Record<string, unknown>;
    return ok({
      jobId,
      status: normalizeJobStatus(data?.status, provider),
      progress: normalizeJobProgress(data?.progress),
      resultUrl: data?.resultUrl as string | undefined,
    });
  }

  async importGeneratedAsset(
    jobId: string,
    provider: GenerationProvider,
  ): Promise<Result<ImportedObject, string>> {
    const result = await this.sendCommand({
      type: PROVIDER_COMMANDS[provider].import,
      params: { job_id: jobId },
    });
    if (!result.ok) return result;
    return ok(this.toImportedObject(result.data, jobId));
  }
}

// ── Singleton ──────────────────────────────────────────────────────────────

let instance: BlenderMCPService | null = null;

export function getService(): BlenderMCPService {
  if (!instance) instance = new BlenderMCPService();
  return instance;
}

/** Reset singleton — used in tests only. */
export function resetService(): void {
  instance = null;
}
