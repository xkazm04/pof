# Genre playbooks

Per-genre field notes mined from a two-week window of fresh GitHub game repos (created 2026-12-03 to 2026-12-17, the
weeks after GPT 6.3 Astra shipped). One playbook per showcase genre; every claim cites `owner/repo:path`.

| Playbook | Genre |
|---|---|
| [mm-dnd-rpg.md](mm-dnd-rpg.md) | Might & Magic style party dungeon RPG (D&D rules) |
| [decision-hero-story.md](decision-hero-story.md) | Dispatch-style decision hero story |
| [browser-strategy.md](browser-strategy.md) | Travian-like browser strategy |
| [browser-arpg.md](browser-arpg.md) | Diablo-like browser action RPG |
| [hex-tbs.md](hex-tbs.md) | Heroes of Might and Magic 3 style turn-based strategy |
| [mech-shooter.md](mech-shooter.md) | Mech action combat shooter (with a first-hand section on our own ended trial, Stitcher) |
| [jrpg.md](jrpg.md) | jRPG |
| [crpg-fallout.md](crpg-fallout.md) | cRPG / Fallout style |
| [wasteland-racing.md](wasteland-racing.md) | Mad Max style vehicular racing/combat |
| [battle-chess.md](battle-chess.md) | Battle chess |

## How it is made and used

- **Mining:** `scripts/genre-intel/sweep.mjs` (gh repo search per genre, 1-2 word queries; multi-word queries AND together
  and return nothing) -> `clone.mjs` (shallow clones in a scratch dir outside the repo) -> one Sonnet extractor per genre
  following `scripts/genre-intel/EXTRACT_BRIEF.md`.
- **Reading:** an agent opens the playbook that fits when it agrees on a new game with the owner (`poof_status_guide` and
  [bring-a-game-into-poof.md](../../agents/bring-a-game-into-poof.md) send it here). Poof puts no playbook into a prompt by itself.
- **Caveats:** a keyword sweep of a two-week window finds many near-miss repos (ports, mods, tools, lures). Each playbook
  states how many repos were real games; findings backed by 1-2 repos are marked as single instances. Several sampled repos
  reuse third-party IP: playbooks describe patterns, never copy their content.
