---
context_map: context-map.json
standard_lenses: .claude/lens-scan/lenses
project_slug: pof
project_name: "pof"
default_lens: development
bundle_stats: .next/diagnostics/route-bundle-stats.json
---

# lens-scan overlay

Written by /adopt-bp 1.3.0 on 2026-10-25; lenses, gates, probes and the current tree since 2026-12-24.

**One product tree: the contexts.** Since 2026-12-24 `.ai/lens-scan/app-structure.json` holds the 36 contexts of `context-map.json`, 1:1. The
owner dropped the tree of October (`/adopt-bp`, 106 features): the Floor Plan rebuild of 2026-12-23 removed the code it described. Refresh it
with `structure.mjs --out .ai/lens-scan/app-structure.json` after the map changes.

The lens manifests are kept in this repo (`standard_lenses`), so a scan needs no other checkout. `agent-dx` is this project's own
lens (`com.xkazm04.agent-dx`): what a coding agent pays to make one correct change.

## Gates

- `npm run typecheck`
- `npm run lint`
- `npm run test`
- `npm run validate` when `standard/`, `apps/marketplace` or `tools/pof-mcp` changed

## Harness

```
command: npx next start -p 3947          # after `npm run build`, with POF_DB_PATH of a throwaway Poof (see Probes)
url: http://localhost:3947
ready: /
sizes: 1440x900
features:
  floor-plan-view: route /?g=rtai
  floor-rooms: route /?g=rtai&at=weapons
  floor-record-pages: route /?g=rtai&at=weapons/pipeline:weapons.weapons-3
  floor-hall: route /?g=rtai&at=hall
  voice-page: route /voice?g=rtai
  art-page: route /art?g=rtai
  combat-lab-page: route /sim?g=rtai
  story-orrery: route /story?g=rtai
```

## Probes

All of them run on a production build of a throwaway Poof, never on port 3001 or `~/.pof/pof.db`. Start and fill it once:

```
npm run try -- start --build --seed large [--root <a game folder>]   # 1,350 records; prints url, game and pid
```

This works in a worktree. Pass its `url` and `game` to the probes below; without `--root` the game is made up and its pictures are small, so
compare memory and transfer only between runs with the same root.

- `startupMs`, `interactionP95Ms`, `blockingMs`, `jankFrames`, `idleWakeups`, `memoryMb` of the eight pages above:
  `node scripts/perf/browser.mjs --game rtai --runs 20 --passes 3 --quiet 15` (`--only plan,room` for some pages)
- `p50Ms`, `p95Ms` (development lens) of the readers: `node scripts/perf/server.mjs --game rtai`, mode `foreign`: the first read after
  another game was written, which is what an open page meets while agents report. For `floor-read-core` it is the theme read that runs
  beside a rebuild: how long everybody else waits.
- `bundleKb`: `node scripts/perf/bundle.mjs`, the JavaScript a page loads before it can start, uncompressed.
- What an open page costs the server, idle and while agents write: `node scripts/perf/open-page.mjs --game rtai --other <id> --pid <server>`.
  Take a game with a folder of its own as `--other`: `gtai` pointed at the same folder counts as the same game, and the page follows both.
- `com.xkazm04.agent-dx`: `node scripts/perf/agent-cost.mjs` prints the static rows for `store.mjs measure --json`; `frictionSites` is judged.

Times count only on a quiet computer. On 2026-12-24 the same reads took 5 to 8 times longer while other sessions worked; transfer,
KB and memory repeated within a few percent.
