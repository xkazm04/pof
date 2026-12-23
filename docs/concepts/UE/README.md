# UE concepts & followups

> **A record, not a description of the app.** Poof no longer drives Unreal. The code these pages name (`src/lib/ue-launch`, the test gate runner, the bridge) and the three plans under "Related" are in git only: `git show before-floor-first:<path>`. What still helps in Unreal is in [the UE5 knowledge pages](../../knowledge/ue5/README.md).

Durable, future-session-oriented notes for PoF's **Unreal Engine integration** —
the autonomy/tooling work that turns UE into something PoF can drive headlessly and
verify. Unlike `docs/superpowers/specs/` (per-change design artifacts) these are the
**maintained reference**: what exists, how to drive it, the hard-won recipes, and the
open followups a future session should pick up.

## Contents

| Doc | Covers |
|-----|--------|
| [l4-autonomous-visual-capture.md](l4-autonomous-visual-capture.md) | The L4 visual-verification gate: how PoF autonomously launches headless UE 5.8, renders a frame, and feeds it to the Gemini check — the architecture, the proven headless-launch recipe + gotchas, what works, and the open content gap. |
| [mcp-parity-audit.md](mcp-parity-audit.md) | The Phase 3 #1 coverage audit: per-candidate verdicts (Epic-COVERED / GAP / residual) deciding what to port to `PoFToolset` vs drop — and the one C++-bound retire blocker (`anim_blueprint`). |
| [mcp-bakeoff-verdict.md](mcp-bakeoff-verdict.md) | The Phase 3 #1 retirement bake-off: coverage-parity map + live `:8000` vs `:8090` spot-checks + rubric → **retire `MCPUnreal`+Go, gated on re-homing `anim_blueprint` as C++**. |
| [go-cpp-stack-decommission.md](go-cpp-stack-decommission.md) | The descope: what's done (config-level — `.mcp.json` flipped to `:8000`), the **manual** physical-removal steps (UE plugin + Go binary), and the **deferred** `anim_blueprint` C++ re-home. |
| [sword-lifecycle-battle-plan.md](sword-lifecycle-battle-plan.md) | **Plan (not started)** — drive a sword concept→2D→3D→equip→attack→hit/damage into the live UE project on the converged stack. MVP the raw process first, then wire each step to PoF UI/API. The "prove the tooling end-to-end → autonomous game dev" use case 1. |
| [followups.md](followups.md) | The running backlog of UE-side followups for future sessions (L4 content gap, Phase 2 long-tail tools, RefreshTools measurement, lit-map alignment, …). |

## Related (elsewhere in docs/)

- [`../../ue58-mcp-convergence-plan.md`](../../ue58-mcp-convergence-plan.md) — the UE 5.8 first-party MCP convergence plan (Phases 0–3).
- [`../../ue58-mcp-phase2-tool-map.md`](../../ue58-mcp-phase2-tool-map.md) — per-tool DROP/PORT verdict vs Epic's toolsets.
- [`../../ue5-companion-plugin-design.md`](../../ue5-companion-plugin-design.md) — the `:30040` PoF Bridge plugin (verification surface).
- `src/lib/ue-launch/` — the reusable autonomous UE launcher (engine-version aware).
- Memory: `project_ue58_official_mcp`, `project_ue58_upgrade`, `project_llm_ue_interface`.
