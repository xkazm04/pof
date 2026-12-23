# Request guards and coding conventions

What every route handler and every file in `src/` follows. How data is stored is in
[state-and-persistence.md](state-and-persistence.md); how pages are built is in [ui-shell.md](ui-shell.md).

## Who may call a writing route

A page on any website can POST `text/plain` to this machine with no CORS preflight. So every handler that writes checks
first where the request came from. There are two checks:

- **`requireOperator`** (`src/lib/api-auth.ts`): agents, scripts and Poof's own pages may call. With `POF_OPERATOR_TOKEN` set, a
  caller must send it (`Authorization: Bearer ...` or `x-operator-token`). Without it, a request from another website is
  refused, and a caller that sends no `Origin` (a program, such as pof-mcp) passes. Set the token before Poof can be
  reached from another computer.
- **The owner's page token**: only the owner's click may do it. The page asks for a token (`GET .../status/gate`, `.../decisions/gate`,
  `.../voice/gate`) and sends it back in a header: `x-poof-gate` for decisions, the Studio and thoughts
  (`statusGateRefusal`, `src/lib/game-status/gate.ts`), `x-voice-gate` for takes, casting and art verdicts (`gateRefusal`,
  `src/lib/voice/gate.ts`). The request must also carry the metadata a browser adds to its own fetch. A token lives
  ten minutes and dies with the server process. Honest limit: a local program that forges those headers and holds a token can pass.

Both refuse a request whose `Host` is not a name of this machine, because a page can point its own DNS name here.
`localhost`, IP addresses and the computer's own name pass (with or without `.local`); list any other in `POF_ALLOWED_HOSTS`, comma separated.
A caller with the operator token is not asked.

`src/__tests__/api/cross-site-writes.test.ts` reads every `route.ts`: a writing verb without a check fails there, and each is
called with a foreign `Origin`. Reads are not guarded.

A path that comes from a request is checked twice: as text (relative, no `..`, inside its folder) and on disk, after links are followed
(`src/lib/floor/read/places.ts`, `src/lib/decision-studio/fileArea.ts`). Use those, do not write another.

## Route handlers

Answers are `{ success: true, data }` or `{ success: false, error }` (`src/types/api.ts`). In `src/lib/api-utils.ts`:

| Server | Client |
|---|---|
| `apiSuccess(data, status?)`, `apiError(message, status?, details?)` | `apiFetch<T>(url, init?)` returns the data, throws on an error |
| `readJsonObject(req)`: a body that is not a JSON object is a 400 | `tryApiFetch<T>(url, init?)` returns a `Result<T, string>` |
| `withRoute(handler, fallback)`: a throw is logged and becomes a 500 | an answer that is not JSON reads "Request failed (HTTP n)" |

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

## Timers and polls

Use `useSuspendableEffect` (`src/hooks/useSuspend.ts`) for a timer or a poll. It is `useEffect` that stops while a parent provides
`SuspendContext = true`. No parent does today, so every pane counts as visible.
