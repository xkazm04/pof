import { type ToolDef, reqStr, optStr, optNum, qs, obj, STR, BOOL, readOnly, writes } from './shared.js';

/**
 * The council family (Decision Studio WPa, 2026-12-18): run the same brief on several model x effort seats
 * ("Fable 5.2 high vs GPT 6.3 Astra xhigh") for attempts, cross-judging or synthesis. A thin adapter over
 * `/api/council/*` (`src/lib/council/runner.ts` in the app); the app validates every field, and a refusal comes
 * back as a tool error with the route's own message.
 *
 * Runs are asynchronous: `pof_council_run` answers at once with the run id; poll `pof_council_get` until the run's
 * `state` is `done`, `failed` or `cancelled`. Every seat is a real CLI call on the owner's subscription.
 */

export const councilPaths = {
  presets: () => '/api/council/presets',
  runs: () => '/api/council/runs',
  run: (id: string) => `/api/council/runs/${encodeURIComponent(id)}`,
  seat: (id: string, seat: string) => `/api/council/runs/${encodeURIComponent(id)}/seats/${encodeURIComponent(seat)}`,
} as const;

const MODES = ['attempts', 'judge', 'synthesis'] as const;
const KINDS = ['text', 'image', 'spike'] as const;

type Rec = Record<string, unknown>;
const isObj = (v: unknown): v is Rec => v != null && typeof v === 'object' && !Array.isArray(v);

function oneOf<T extends string>(args: Rec, key: string, allowed: readonly T[]): T {
  const v = reqStr(args, key);
  if (!(allowed as readonly string[]).includes(v)) throw new Error(`"${key}" must be one of: ${allowed.join(', ')}; got "${v}"`);
  return v as T;
}

const SEAT = obj({
  id: { type: 'string', description: 'Stable within the run: "s1", "s2", ...' },
  cli: { type: 'string', enum: ['claude', 'codex'] },
  model: { type: 'string', description: 'The model id the CLI takes ("claude-fable-5-2", "gpt-6.3-astra").' },
  effort: { type: 'string', enum: ['low', 'medium', 'high', 'xhigh', 'max'] },
  label: { type: 'string', description: 'Display name, e.g. "Fable 5.2 high".' },
}, ['id', 'cli', 'model', 'label']);

/** One run without its outputs (a text output can be pages) and without its seats (a blind run hides them). */
function runLine(r: Rec): Rec {
  const brief = isObj(r.brief) ? r.brief : {};
  const prompt = typeof brief.prompt === 'string' ? brief.prompt : '';
  const outputs: Record<string, number> = {};
  for (const o of Array.isArray(r.outputs) ? r.outputs : []) if (isObj(o)) outputs[String(o.state)] = (outputs[String(o.state)] ?? 0) + 1;
  return {
    id: r.id, mode: r.mode, state: r.state, origin: r.origin, blind: r.blind, createdAt: r.createdAt,
    ...(r.endedAt ? { endedAt: r.endedAt } : {}),
    kind: brief.kind,
    brief: prompt.length > 120 ? `${prompt.slice(0, 119)}…` : prompt,
    outputs,
  };
}

export const COUNCIL_TOOLS: ToolDef[] = [
  {
    name: 'pof_council_presets',
    annotations: readOnly('Council: presets'),
    description: 'The named council seat sets (e.g. "fable-high-vs-astra-xhigh": Claude Fable 5.2 high vs Codex GPT 6.3 Astra xhigh), each with its seats (cli, model, effort, label). Pass a preset id to pof_council_run.',
    inputSchema: obj({}),
    example: { args: {}, note: 'Read-only; the presets are defined in the app\'s code.' },
    handler: async (_args, pof) => pof.get(councilPaths.presets()),
  },
  {
    name: 'pof_council_run',
    // Spends: every seat is a real model call on the owner's subscription; writes files under outDir.
    annotations: writes('Council: start a run', { openWorld: true }),
    description:
      'Start a council run: the same brief on several model x effort seats, in parallel (at most 3 CLI children at once on the machine). '
      + '`mode`: attempts (every seat answers), judge (every seat scores the OTHER seats\' outputs of `ofRunId`; never its own), synthesis (the first seat fuses `ofOutputIds` of `ofRunId` into one new output; put the owner\'s notes in `prompt`). '
      + '`kind`: text (an answer; `schema` asks for JSON), image (codex seats only: one PNG per seat), spike (a self-contained index.html per seat). '
      + 'Give `preset` (see pof_council_presets) or `seats`. `outDir` must be an absolute folder inside the Poof file area (`~/.pof/games/<gameId>/...`). '
      + 'Answers at once with the run (state "running", outputs "pending"); poll pof_council_get with its id. Costs one model call per seat.',
    inputSchema: obj({
      mode: { type: 'string', enum: [...MODES] },
      kind: { type: 'string', enum: [...KINDS] },
      prompt: { type: 'string', description: 'The brief in plain words (judge: how to judge; synthesis: direction and the owner\'s notes).' },
      preset: { type: 'string', description: 'A preset id from pof_council_presets. Give this or seats.' },
      seats: { type: 'array', items: SEAT, description: 'Explicit seats instead of a preset.' },
      outDir: { type: 'string', description: 'Absolute folder inside the Poof file area where outputs land (<outDir>/<seatId>/...).' },
      origin: { type: 'string', description: 'Who asked; default "mcp".' },
      blind: { ...BOOL, description: 'Hide seat identity on reads until the run is revealed.' },
      refs: { type: 'array', items: STR, description: 'Absolute context files (reference images, docs) inside the file area or a game folder.' },
      schema: { type: 'object', description: 'kind text: a JSON schema the answer must satisfy.' },
      ofRunId: { type: 'string', description: 'judge / synthesis: the run whose outputs are judged or fused.' },
      ofOutputIds: { type: 'array', items: STR, description: 'judge / synthesis: which outputs of ofRunId (default: every finished one).' },
      timeoutMs: { type: 'number', description: 'Wall-clock cap for the whole run, ms (default 60 min).' },
      seatTimeoutMs: { type: 'number', description: 'Per-seat wall clock for this run, ms (default: spike 40 min, others 10 min); may not exceed the run timeout.' },
    }, ['mode', 'kind', 'prompt', 'outDir']),
    handler: async (args, pof) => {
      const mode = oneOf(args, 'mode', MODES);
      const kind = oneOf(args, 'kind', KINDS);
      // preset vs seats, outDir confinement and every other field are judged by the app's route (one validation door).
      const preset = optStr(args, 'preset');
      const ofRunId = optStr(args, 'ofRunId');
      const brief: Rec = {
        prompt: typeof args.prompt === 'string' ? args.prompt : '',
        kind,
        ...(Array.isArray(args.refs) ? { refs: args.refs } : {}),
        ...(isObj(args.schema) ? { schema: args.schema } : {}),
        ...(ofRunId ? { of: { runId: ofRunId, ...(Array.isArray(args.ofOutputIds) ? { outputIds: args.ofOutputIds } : {}) } } : {}),
      };
      const body: Rec = {
        mode,
        brief,
        ...(preset !== undefined ? { preset } : { seats: args.seats }),
        origin: optStr(args, 'origin') ?? 'mcp',
        outDir: reqStr(args, 'outDir'),
        ...(typeof args.blind === 'boolean' ? { blind: args.blind } : {}),
        ...(typeof args.timeoutMs === 'number' ? { timeoutMs: args.timeoutMs } : {}),
        ...(typeof args.seatTimeoutMs === 'number' ? { seatTimeoutMs: args.seatTimeoutMs } : {}),
      };
      return pof.post(councilPaths.runs(), body);
    },
  },
  {
    name: 'pof_council_runs',
    annotations: readOnly('Council: list runs'),
    description: 'The council runs, newest first: id, state, mode, the start of the brief and how many outputs are in each state. Use it to find a run again when you no longer have its id, or before starting one that may already exist; read the outputs with pof_council_get.',
    inputSchema: obj({
      origin: { type: 'string', description: 'Only runs asked by this origin ("mcp", or the one you passed to pof_council_run).' },
      limit: { type: 'number', description: 'How many (default 10, at most 200).' },
    }),
    example: { args: { limit: 3 } },
    handler: async (args, pof) => {
      const reply = await pof.get<{ runs?: unknown[] }>(`${councilPaths.runs()}${qs({ origin: optStr(args, 'origin'), limit: optNum(args, 'limit') ?? 10 })}`);
      return { runs: (Array.isArray(reply.runs) ? reply.runs : []).filter(isObj).map(runLine) };
    },
  },
  {
    name: 'pof_council_get',
    annotations: readOnly('Council: read a run'),
    description:
      'One council run: its state (running, done, failed, cancelled) and every output (label A/B/..., state, text, files relative to the run\'s outDir, judge scores, error, usage). '
      + 'Poll it after pof_council_run until the state is done, failed or cancelled. A blind run shows no seat identity until it is revealed (POST /api/council/runs/<runId>/reveal).',
    inputSchema: obj({ runId: { type: 'string', description: 'The run id pof_council_run returned ("cr-...").' } }, ['runId']),
    handler: async (args, pof) => pof.get(councilPaths.run(reqStr(args, 'runId'))),
  },
  {
    name: 'pof_council_cancel_seat',
    // Kills one seat's CLI children (by their own PIDs) and ends its output; the rest of the run goes on.
    annotations: writes('Council: cancel one seat', { destructive: true, idempotent: true }),
    description:
      'Cancel ONE seat of a running council run (the owner descopes it, e.g. "drop the GPT 6.1 variant"); the other seats go on and the run ends by them. '
      + 'A pending seat never starts; a running seat\'s CLI processes are killed. Its output ends failed with error "cancelled: <reason>"; a spike/image seat that already wrote its entry file keeps its files (partial: true). '
      + '`seat` is the seat id ("s2") or, for a blind run, the output label ("B"). Answers the run.',
    inputSchema: obj({
      runId: { type: 'string', description: 'The run id ("cr-...").' },
      seat: { type: 'string', description: 'The seat id ("s2") or the output label ("B").' },
      reason: { type: 'string', description: 'Why, in a few words, e.g. "descoped by the owner" (default "cancelled by the operator").' },
    }, ['runId', 'seat']),
    handler: async (args, pof) => {
      const reason = optStr(args, 'reason');
      return pof.post(councilPaths.seat(reqStr(args, 'runId'), reqStr(args, 'seat')), reason !== undefined ? { reason } : {});
    },
  },
];
