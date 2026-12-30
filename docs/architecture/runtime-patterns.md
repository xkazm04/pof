# Request guards and coding conventions

What every route handler and every file in `src/` follows. How data is stored is in
[state-and-persistence.md](state-and-persistence.md); how pages are built is in [ui-shell.md](ui-shell.md).

## Who may call a route

`src/proxy.ts` stands before **every** route under `/api`, reads included: it passes this computer, a device the owner let in
and a tool with `POF_OPERATOR_TOKEN`, and refuses everything else ([devices.md](devices.md), "The door"). A read needs no more.

A handler that writes asks again by itself. Anything that reaches the port can write any header it likes, and a page on any website can
also POST `text/plain` to this machine with no CORS preflight. So every handler that writes checks first who calls. "This
computer" is told by the socket (`isThisComputer`, `src/lib/devices/peer.ts`, stamped at server start); another device is told
by the credential the owner approved for it ([devices.md](devices.md)). There are two checks:

- **`requireOperator`** (`src/lib/api-auth.ts`): agents, scripts and Poof's own pages may call. `POF_OPERATOR_TOKEN`, sent as
  `Authorization: Bearer ...` or `x-operator-token`, passes from anywhere. From this computer without a token configured, a
  program passes and another website is refused. With one configured, the token, or the page token the owner's page holds
  (pages have no operator token). From another machine otherwise: an approved device on this app's own origin, else 403.
- **The owner's page token**: only the owner's click may do it. The page asks for a token (`GET .../status/gate`, `.../decisions/gate`,
  `.../voice/gate`) and sends it back in a header: `x-poof-gate` for decisions, the Studio and thoughts
  (`statusGateRefusal`, `src/lib/game-status/gate.ts`), `x-voice-gate` for takes and casting (`gateRefusal`,
  `src/lib/voice/gate.ts`). On this computer the request must also carry the metadata a browser adds to its own fetch; from
  another machine that metadata proves nothing, and the device's cookie takes its place (`isBrowserFetch`). A token lives
  ten minutes and dies with the server process. Honest limit: a program on this computer that forges those headers and holds a
  token can pass.

`refuseCrossSite` refuses another website and nothing else; it alone guards only what anybody may do (asking to be let in).

All of them refuse a request whose `Host` is not a name of this machine, because a page can point its own DNS name here.
`localhost`, IP addresses and the computer's own name pass (with or without `.local`); list any other in `POF_ALLOWED_HOSTS`,
comma separated. A caller with the operator token is not asked by the guard. `src/proxy.ts` asks the same before every
route, with or without a token. A proxy makes Next buffer a request body up to 10 MB and cut it
there, so no route may take a larger one.

`src/__tests__/api/cross-site-writes.test.ts` reads every `route.ts`: a writing verb without a check fails there, and each is
called with a foreign `Origin`. `src/__tests__/api/devices/every-route.test.ts` sends each route through the door from another
machine, and lists the guard each writing route has behind it: a new one has no row and fails.
Both can read a handler only as `export const POST` or `export function POST` in `src/app/api/**/route.ts`;
`src/__tests__/api/route-exports.test.ts` refuses any other form or place, and a server action.

A path that comes from a request is checked twice: as text (relative, no `..`, inside its folder) and on disk, after links are followed
(`src/lib/floor/read/places.ts`, `src/lib/decision-studio/fileArea.ts`). Use those, do not write another.

## Route handlers

Answers are `{ success: true, data }` or `{ success: false, error }` (`src/types/api.ts`). In `src/lib/api-utils.ts`:

| Server | Client |
|---|---|
| `apiSuccess(data, status?)`, `apiError(message, status?, details?)` | `apiFetch<T>(url, init?)` returns the data, throws on an error |
| `readJsonObject(req)`: a body that is not a JSON object is a 400 | `tryApiFetch<T>(url, init?)` returns a `Result<T, string>` |
| `withRoute(handler, fallback)`, or `apiFault(e, fallback)` in a handler's own `catch`: a throw is logged and becomes a 500 | an answer that is not JSON reads "Request failed (HTTP n)" |

No fault stays silent: `src/__tests__/api/route-faults.test.ts` calls every handler with a request and a database that throw, and expects the
envelope and a line in the log. A 500 that a write module answers itself (`run` in `game-status/writes.ts`, `guard` in the Studio) is logged there.

**Every failed answer leaves one line.** `apiError` with 500 or more logs itself, with method and path when the route is
wrapped in `withRoute`; it stays quiet when the route logged the same words just before. An answer built without
`apiError` logs nothing. Where the lines are kept: [state-and-persistence.md](state-and-persistence.md), "The log file".

`fileResponse` (`src/lib/file-response.ts`) serves a file with byte ranges, for sounds and clips.

Pages call relative addresses (`/api/...`). An absolute one comes from `getOriginFromRequest(request)` in a handler, or
`getAppOrigin()`; both are in `src/lib/constants.ts`.

## Coding conventions

`eslint.config.mjs` holds most of these. Under `src/components/floor` and `src/lib/floor` they are errors, elsewhere some are warnings.

- **Imports** use `@/` (it is `src/`), never `../../`. The shared contracts of the Standard are `@pof-std/<package>`.
- **Logging** goes through `logger` (`@/lib/logger`). `console.error` is allowed outside the Floor Plan.
- **Colours** are never typed in. Floor Plan surfaces use CSS variables; elsewhere take `STATUS_*`, `ACCENT_*` or
  `MODULE_COLORS` from `@/lib/chart-colors`, or a variable of `globals.css`.
- **Transparency** comes from `withOpacity(color, OPACITY_20)`, `statusBg` and `statusBorder`. Gluing digits to a colour string breaks
  when the colour is a `var()`; ESLint refuses it.
- **Text** is 12 px or larger. `MicroLabel` owns the few smaller labels.
- **Runtime colours** go in `style={{ ... }}`: Tailwind cannot build a class from a template literal.
- **Waiting times** are named in `UI_TIMEOUTS` (`@/lib/constants`), not typed as numbers.
- **Expected failures** return `Result<T, E>` (`@/types/result`, with `ok` and `err`); a throw is for a fault.
- **Boundaries parse.** Data from a file, the database or an agent goes through a zod schema or a guard. No `as unknown as`
  in the Floor Plan.

Two React 19 rules that catch people:

- A "mounted" flag set in `useEffect` is an error (`react-hooks/set-state-in-effect`). Read the client side with
  `useSyncExternalStore(() => () => {}, () => true, () => false)`.
- `Date.now()` and `Math.random()` while rendering are errors (`react-hooks/purity`), `useMemo` included. Take the time from a
  record or a prop.

## Checks

There is no commit hook and no CI: a hook over a shared checkout would put one session's half-written file on everybody.
Two commands stand in for them.

- **`npm run check:scoped -- <files>`** is the check of one piece of work (`scripts/scoped-check.mjs`; what it runs is in
  `CLAUDE.md`). If TypeScript exits unsuccessfully without diagnostics on the initial check or on a retry, the check fails.
  A new guard needs no registration: a test that lists a folder is one (`scripts/guard-tests.mjs`).
- **`npm run validate`** is the full check (`scripts/validate.mjs`, its `PARTS`). Every part runs also after a red one, and
  it ends with a table of part, result, time and the first lines that say why; the exit code is 1 when any part is not green.
  Each part's output stays in `node_modules/.cache/pof-validate/`. `--only lint,build` runs some of them. The short parts
  run side by side, the test runners one at a time. The `build` part collects page data with a throwaway database, and is
  left out while `next start` serves this repository (`next dev` writes `.next/dev` and is not disturbed).
- **The standard tests are not run again for the same content** (`scripts/validate-cache.mjs`). The table says
  `same as <time>, not run` in place of green while everything they read is what it was at their last green run on this
  computer: `standard/`, the few files it imports from outside, the lockfile and what is installed, the Node version, the
  `POF_`/`POOF_` variables and the showcase kits. A red or stopped run leaves no record, a variable that switches on a GPU,
  cooked-world or tool test always runs them, and `--all` runs everything. A new import from outside `standard/` goes on
  its `OUTSIDE` list (a test says so).

The MCP server's `build` moves new files into `tools/pof-mcp/dist` one by one, `index.js` last, so a session that starts
from it during a check finds a whole server (`tools/pof-mcp/scripts/build.mjs`).

A test can not spend: `src/__tests__/helpers/spendFloor.cjs` refuses to start a paid program or an engine, to call another
machine, or to call the running Poof; replace the starter or the request in the test.

## Timers and polls

A poll is a plain `useEffect` with an interval from `UI_TIMEOUTS`. It skips its turn while the tab is hidden
(`document.visibilityState`) and clears its interval when the component goes.
