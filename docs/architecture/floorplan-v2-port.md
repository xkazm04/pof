# Floor Plan v2: port plan (prototype -> Poof)

> History. How the Floor Plan works today is in [floor-plan.md](floor-plan.md).

Status: **ported and cut over** (2026-12-21, WP-C). The new Floor Plan (`src/components/floor/`, `src/lib/floor/`,
`/api/games/[gameId]/floor/**`) is the cockpit's Overview for every game at `/` and `/layout?v=cockpit&g=<id>`, with
no `fp=2` flag; the old Floor Plan, `/decide` and the built-in Blueprint cockpit are deleted (section 11 lists what is
left). The brief (owner, 2026-12-21): "prepare project for porting the final version of prototype into the codebase,
replacing experience in Floor Plan and /decide route. All other layers and adjustments will be designed with another
session on top of the codebase".

## 1. What is being ported

The final prototype is a static, owner-approved design of the whole Floor Plan, built over ten contest rounds
(2026-12-19..21). It lives outside git, as a keeper:

```
.contest/prototypes/floorplan-v2-baseline/
  app/index.html        open from disk (file://); app/NOTES.md is the map of every layer, surface, file and data read
  data/                 l0/l1/l1-scale/l2/lore/hall .js+.json, SCHEMA*.md, maps.js, img/, l2media/ (incl. rtai/survey), media/, current-decide/, TASTE.md
  derivations/          the scripts that derived every staged field from real sources (l1, l2, lore, hall) + their briefs
  port/                 Q0-INVENTORY.md (code inventory, duplicates, tokens, state, keys, URLs, smells) and roles.json (style contract)
  briefs/               every build brief of the rounds; shots-*/ the verified screenshots per round
  work/                 backups before each round
```

It **replaces** two things in the app:

| Today | Where | Size |
|---|---|---|
| Floor Plan | `src/components/layout-lab/game/floorplan/` (mounted by `cockpit.tsx` under `/` and `/layout?v=cockpit&g=<id>`) | 119 files, ~7,756 TS/TSX + ~1,450 CSS lines, 11 CSS files |
| Decision Studio page | `/decide` (`src/app/decide/page.tsx`, `src/components/decide/`) | 37 files, ~3,520 lines |

The two are entangled today (Floor Plan imports `decide/inlineMarkdown`, `OptionText`, `api`, `VariantMedia`; `/decide`
imports the Floor Plan's `MarkGlyph`/`MARK_LABEL`; the hall links to `/decide`). The new Hall absorbs `/decide`.

## 2. The owner's decisions (verbatim, the pass conditions)

Design, by layer (contest records in Obsidian `Contest/contests/floorplan-*.md`; owner taste in `data/TASTE.md`):

| Layer / surface | Chosen | Owner's reason, in his words |
|---|---|---|
| L0 look | `floorplan-l0-craft` A/1 "Porcelain Maquette" + C/1 header, L1 layout, footer | "keep A/1 as new baseline for L0 floor plan. Combine C/1's page header and L1 layout, and footer" |
| L0 zoom | three levels | "max zoomed out ... display only their category ... Mid detail can stay as is ... Zoomed in level will remove area illustration and give more space for inner content" |
| Game theme | themes as data, RTAI own icon set | "try to apply game-specific artstyle into RTAI"; "create rather unique icons in style of RTAI characters concept art instead of recoloring original icons" |
| L1 | `floorplan-l1` B/1 "Punchcard" | coverage strip over a paged table defaulting to incomplete; "Fairly developed game will contain thousands of assets ... intelligent search ... paginated and showing by default those not completed" |
| L2 | `floorplan-l2` B/1 "Proof Sheet" | pipeline strip per item (lore, concept, in game, motion, voice/impact) |
| Story group | economy ledger + L2, quests/acts checklist, dialogue merged into Quests, achievements L2, arena/zone map pieces | owner's round of 2026-12-21 (briefs/B1-STORY.md, B2-MAPS.md) |
| Codex / lore | `floorplan-lore-l1` B/1 "The Stripboard" | "Lets keep B/1 as the winner" |
| The Hall | `floorplan-hall` A/1 "Match Cut" | "lets pick A/1"; replaces `/decide` |

Standing owner rules carried from the rounds: no page scroll on the landing and every layer (regions scroll inside);
text never under 12 px; L1 "always dense space efficient table ... descriptive metadata and detail into L2"; honesty
(`unknown` is not `missing`; generated symbols are never presented as game art; demo data labelled); no minimap on L0.

## 3. Data plane: what exists, what must be built

The prototype reads staged globals. Each must come from a real source in the port. `derivations/` shows how every field
was computed offline; port those derivations into server code, do not re-invent them.

| Prototype data | Live source today | Gap to build |
|---|---|---|
| L0 nodes, groups (equipment/story/assets/gameplay/core), honesty states | `GET /api/games/[g]/status` (`pof.status-snapshot/4`), fixed `PLAN_ROOMS` (`standard/packages/contracts/src/production.ts:58`) | **None for groups, per-game node lists or honesty states.** Needs an agent-managed area structure (section 4) |
| L1 rows + coverage facets | PoF: `pipeline_artifacts` + catalogs; RTAI: snapshot `production.{acts,characters,inventory,metrics}` (`setProduction`) | Facet derivation (derivations/l1), economy items (derivations/l1 + story builder), the synthetic scale set stays a dev fixture |
| L2 character / weapon / ability | `production.characters`, voice routes, `combat-lab`, `art` | Per-item pipeline assembly (derivations/l2); **a media route** for GIFs, audio, webp (today `files/image` serves images only, 8 MB) |
| L2 quest map | `GET .../story` (`pof.storygraph/1`), `.../quests` (GTAI only) | Edge sourcing as staged (derivations/l2: no invented edges) |
| L2 zone / arena map pieces | none | Survey captures: RTAI `tools/survey/survey.mjs` (merged to RTAI main 2026-12-21) writes images + `survey.json` with `boundsM`; Poof needs an ingest + route |
| Codex / lore | none | `derivations/lore/build-lore.mjs` as a server derivation or an agent-written store |
| Hall: decisions, studio rounds, voice casting, operations, agents | `gs_decisions`, `studio_*`, `voice_*`, `voice_cast_candidates`, `gs_inbox`, `gs_problems`, `gs_work`, `gs_thoughts`, `.../lanes` | One Hall read model over these (derivations/hall/stage-hall.mjs); writes go through the existing doors (`status/actions`, `studio/submit`, `studio/handoff`) |
| Themes + art sets | two lab themes (`lab-tokens.css`), `pof.game.json` is `z.strictObject` with no theme | `pof.theme/1` (section 5) |

Known data conflicts to keep visible, not resolve silently: RTAI voice (line DB 0 recorded takes vs snapshot "23
voiced TEMP" vs 8 TEMP files), economy values "Not stated" for 8 of 10 items, survey captures cover 9/15 district and
5/7 arena rows, Pillars of Fortune has no decision source.

## 4. Agents manage the structure (owner, 2026-12-19, recorded in `prototypes/floorplan-l0-v2/FUSION.md`)

- Agents keep driving the Floor Plan from outside (`POST .../status/write`, 13 ops; pof-mcp `poof_status_write`;
  `docs/agents/floor-plan-handoff.md`). Every number, picture and state on the map is agent-written data.
- **The area structure becomes agent-managed data, AI as the primary manager**: which areas exist per genre and
  maturity, their group, lot, size, symbol and honesty state. The owner reviews and overrides; "Propose area" becomes
  a request to that agent. Needs: a contract schema next to `production.ts`, a `gs_*` table, a write op in both op
  lists (`route.ts:35`, `tools/pof-mcp/src/tools/status.ts:26`), snapshot `/5`, MCP schema + guide text. Today
  `AREA_IDS`/`PLAN_ROOM_IDS` are hard-coded in pof-mcp (`status.ts:35,39`).
- **Supersedes** fleet DECISION 2026-12-19 "never add a room by adding an area" (`PLAN_ROOMS`). The owner retires it
  at port time.
- Stability: growth-lots placement (a new area takes the nearest free lot; nothing moves); a rebalance is a deliberate
  agent action shown as before/after.

## 5. Themes as data

The prototype proves a game re-themes through tokens alone (`app/themes.js`: universal + `rtai` extends universal, 47
values, 0 RTAI-specific CSS rules after 7 added axes: depth, hard shadow offset, edge width, grain, halftone,
misregistration, symbol filter; plus a per-theme art set). Port as `pof.theme/1` in the game repo (`pof.game.json`
schema change or a sibling file), agent-derived from the game's art, feeding generated CSS variables. Components read
tokens only. ESLint's hex rule warns in JS/TS only; CSS is not linted, so add a token gate (section 7).

## 6. Decisions (owner, 2026-12-21, single-select round)

| # | Question | Owner's answer |
|---|---|---|
| 1 | Where the Floor Plan lives | **Keep `/` and the cockpit URL** (`/layout?v=cockpit&g=<id>`); the new component replaces the old one inside the lab cockpit |
| 2 | `/decide` | **Delete outright**; every agent guide, MCP text and link is rewritten to the Hall URL in the same change |
| 3 | Area structure | **Derived default + agent override**: Poof derives each game's structure from its data; agents rearrange it through a new write op |
| 4 | Dark mode | **Light + game themes**: universal light or the game's own theme; Studio dark does not apply to the Floor Plan |
| 5 | Lore source | **Agent writes it via an op** (`setLore`); the offline lore script becomes the agent's recipe |
| 6 | Synthetic scale set | **Dev and test only**: a fixture for performance gates and a dev flag, never in the product header |
| 7 | Pillars of Fortune | **All games** on the new Floor Plan; the Blueprint cockpit for built-ins retires with it |
| 8 | Game theme storage | **`pof.theme.json` in the game repo**, beside `pof.game.json`, icons in the game repo too |

Director decisions by convention (not owner calls): co-located CSS Modules over generated token variables; new code in
`src/components/floor/` (client) and `src/lib/floor/` (server read models, pure derivations) with write-op payload
schemas in `@pof-std/contracts`; one state module, one keymap registry with scopes, one URL encoder (cockpit URL +
`at=<room>[/<kind>:<key>]`); the Hall writes only through the existing doors (`status/actions`, `studio/submit`,
`studio/handoff`) with one shared gate-header constant; RTAI's approved content is seeded through the real write ops
(not copied into the app).

### What the code inventory found (`port/Q0-INVENTORY.md`, 2026-12-21)

111 components with 48 duplicate families (the extraction checklist); 53 layer-1 tokens (RTAI overrides 52, plus a
43-key art set) and 102 CSS + 28 JS layer-2 names; 0 colour literals in CSS rules, but about 99 inline `color-mix()`,
574 px font sizes, 130 radii, 58 z-indexes and 109 durations that become token roles or get rejected with a reason;
57 style-contract roles in `port/roles.json`, each quoting the owner. The five risks it names, which the decisions above
must answer:

1. **State vocabularies disagree**: eight glyph maps, and two status normalisers treat "proposed" differently. One
   shared state module, since honest states are the product.
2. **URL contracts drift**: the Hall writes `#<game>/hall-decisions` (NOTES says `#<game>/hall`), the L2 back stack
   disagrees with browser history, Hall and L1 filters never reach the URL.
3. **Keyboard has no scopes**: seven Esc behaviours, 1-9 has three meanings, `[ ]` on an open L2 switches the room
   underneath, D on L1 wipes filters. One keymap registry with scopes and a conflict report.
4. **Per-frame and per-keystroke rebuilds**: the plan rebuilds rooms and forces layout every animation frame; room
   search rebuilds the whole table on each keystroke (6,476 rows at scale). Virtualise and memoise.
5. **Theme and content logic leak out of tokens**: 10 `[data-theme=rtai]` CSS rules, ~21 `'rtai'` branches in JS, game
   copy and ids hard-coded in the Hall. All of it becomes theme data or game data.

Tooling note: `style-contract.py` cannot capture from a `file://` path with a hash route (`#` becomes `%23`); serve the
prototype over `http://` (it captured 16 sampled roles with none missing that way).

## 7. Gates and budgets (Q2, Q4)

Start the new code at zero: no `any`, no `as unknown as`, no raw hex/px in component styles (token allow-list), file
cap (400 LOC), no raw `keydown` listeners outside the keymap, 12 px floor (ESLint rule exists for classNames/inline),
boundaries/cycles. Prove each gate red once on a seeded violation. Performance: virtualise every list that can exceed a
screen and prove it at 10x the prototype's volume (L1 scale fixture 6,476 rows -> 65k); media facts (duration, poster,
peaks) computed at ingest, not probed in the browser; bundle budget per route by byte count.

## 8. Work packages (suggested order)

| WP | Scope |
|---|---|
| 0 | Contracts + read models (L0 structure schema, L1/L2/lore/hall shapes from `data/SCHEMA*.md`), media route, gates at zero |
| 1 | Tokens + `pof.theme/1` + art sets (universal, RTAI); generated CSS variables |
| 2 | L0: map, groups, three zoom levels, hall card, header, footer |
| 3 | L1: coverage strip + paged table + Open cue + Show-all; economy ledger; achievements; Find |
| 4 | L2: Proof Sheet stages, media players, quest map + checklist, arena/zone map pieces with survey layer |
| 5 | Codex / lore Stripboard + L0 lore room |
| 6 | The Hall (Match Cut): queue, compare, audition, operations, keyboard; `/decide` cut over to it |
| 7 | Agent-managed structure ops + pof-mcp + `floor-plan-handoff.md` |
| 8 | Delete the old trees, retire their tests, update docs (below), prove nothing reaches the old code |

Each WP is held to the promotion procedure (`.claude/skills/contest/references/promotion.md`): `port/roles.json` +
`style-contract.py` at 0 deviations, the owner-named interactions driven in a browser, side-by-side frames, then the
live product.

## 9. Cutover and deletion (Q5)

Delete in the same change as each cutover: `src/components/layout-lab/game/floorplan/` and `src/components/decide/`
once nothing reaches them. Update: `cockpit.tsx:19,93-94`, `src/lib/decision-studio/urls.ts`, the pof-mcp guide text
(`tools/pof-mcp/src/tools/status.ts:283`) and `status.test.ts:356` (asserts `/decide?g=`),
`scripts/decision-studio/import-spike.mjs:109`, `docs/agents/floor-plan-handoff.md`, `.claude/skills/pof-mcp/SKILL.md`.
Tests: retire `src/__tests__/components/floorplan/` (14 files) and `components/decide/` (7) with their surfaces;
keep the server tests (`lib/game-status/*`, `lib/decision-studio/*`, `lib/dispatch/thought-*`, cockpit tests, pof-mcp).
Docs to rewrite: `project-status.md` (routes, page), `decision-studio.md` (page, hand-off), `ui-shell.md`,
`pipelines-descope-plan.md`, `docs/README.md`.

## 10. Exit

All four, with numbers: style contract 0 deviations on the owner-named roles and every named interaction driven;
gates green at zero and each proven red once; budgets held with the measuring command named; the old Floor Plan and
`/decide` code gone with nothing reaching it.

## 11. After the cutover (2026-12-21, WP-C)

Done in the cutover change: `cockpit.tsx` renders `FloorApp` on Overview for every game (a registered game whose
folder broke keeps its reason view); `useFloorV2`, `wantsFloorV2` and `FloorAddress.v2` are gone; deleted with a grep
proof: `src/components/layout-lab/game/floorplan/**`, `src/app/decide/**`, `src/components/decide/**`,
`src/components/layout-lab/game/blueprint/**`, `src/lib/games/blueprint/**`, `src/app/api/games/blueprint/**`, their
tests, `e2e/blueprint-*.mjs`, the Blueprint's own gate (`scripts/games-overview/**`, `scripts/generate-blueprint.mjs`,
`tsconfig.games-overview.json`, `check:games-overview` / `prove:games-overview` in `package.json`); the Cast tab no
game has any more (`roomsOf`); the `blueprint` reserved game id; every `/decide` link rewritten to the Hall
(`hallUrl`, pof-mcp guide and decide tools, `import-spike.mjs`, agent docs).

What is left, and why:

- **Thoughts have no human surface.** The old Floor Plan drew the thought composer and the review (approve, send back,
  resume, cancel); the new page lists thought-linked work as Hall operations only. `/api/games/<id>/thoughts/**` and
  the runner are unchanged. Needs a design round.
- **Live data gaps the client cannot close:** RTAI's act quest maps carry no `lines` ids on their nodes, so the
  "Lines n · voiced m" badges stay off (the line table is read; `src/lib/floor/read/l2/questmap.ts` must link beats to
  dialogue rows); Gloria's attack stage has no registered GIF, so its clip and frame stepping show only on fixtures.
- **Dead after the deletion, outside this change's scope:** the `room=cast` sheet grammar in `src/lib/shell/labRoute.ts`
  and `voice/voiceRoomParam.ts` (`sheetHref`, `openSheet`, `useSheetAddress`; `ROOM_LABEL.cast` stays so old links
  parse), the `ProjectFacts` component (`engineWords` is still used), and `GET /studio/media` (no page reads it).
- The style-contract exit numbers (section 10) belong to the UI packages' reports, not to the cutover.

