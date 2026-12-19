# Game systems: multiplayer, quests, Blueprint transpile, and the modules that carried no extra know-how

Harvested from `src/components/modules/game-systems/**`. Sources are cited at commit `4c2bf1b4f`.
`GS/` = `src/components/modules/game-systems/`.

Tags: **[UE]** UE5-specific, **[N]** engine-neutral.

## Physics, save/load, input: nothing beyond the live registry

`PhysicsView.tsx`, `SaveLoadView.tsx` and `InputView.tsx` are three-line `createSimpleModuleView(...)` wrappers. These modules carry
no extra Chaos substep, USaveGame versioning or Enhanced Input know-how of their own. Their checklists, knowledge tips and pitfalls
live in files that stay:

- `src/lib/module-registry.ts`
- `src/lib/knowledge/ue-gotchas.ts`
- `src/lib/evaluator/module-eval-prompts.ts`

See [README.md](README.md). Deleting the views loses nothing.

## Multiplayer: little in the views

1. **[UE] Blueprint replication flags.** A replicated Blueprint variable carries `CPF_Net`. A RepNotify variable carries
   `CPF_RepNotify` and needs an `OnRep_<Var>()` handler. A variable with neither flag stays local, for example an aim offset.
   (`GS/multiplayer/ReplicationScaffoldPanel.tsx:23-33,156-164`)
2. **[UE] What replicated C++ needs to compile.** If a class has any replicated property, it needs:
   - `#include "Net/UnrealNetwork.h"`;
   - a `GetLifetimeReplicatedProps()` that calls `Super::` and has one `DOREPLIFETIME` per property;
   - the `OnRep_` handlers.

   A class with no replicated properties needs none of this. (`ReplicationScaffoldPanel.tsx:70-73,206`. The emitter is
   `src/lib/replication-scaffolder.ts:6,24,91-103`, which stays live through `blueprint-cpp-codegen`.)
3. **[UE] Authority.** Health is server-authoritative and replicated. Values that drive the HUD, such as ammo, use RepNotify.
   (`ReplicationScaffoldPanel.tsx:27-28`)

The views contain no NetUpdateFrequency, relevancy distances or CMC/GAS prediction numbers. Those topics live in the multiplayer
checklist in `src/lib/module-registry.ts`.

## Quests and dialogue: little in the views

4. **[N] Quest taxonomy.** (`GS/DialogueView/constants.ts:18-49`)
   - Categories: main, side, bounty, exploration, fetch.
   - Objective types: kill, collect, interact, reach-location, escort, defend, talk.
   - Difficulty: 1-5.
5. **[N] Generating a quest.** Generate quests from a scan of project actors and level-design documents. Each quest has:
   - objectives;
   - a dialogue tree of nodes with choices;
   - rewards;
   - a route through zones.

   Record when the quest was generated and from which level document. (`GS/DialogueView/QuestGeneratorPanel.tsx:75-86,134`,
   `QuestCard.tsx:115-144`)

## Blueprint → C++ transpile (the domain rules in the views)

The node-to-C++ mapping tables are in `src/lib/blueprint-cpp-codegen*` and `src/lib/blueprint-transpiler/`, which stay live
through `/api/blueprint-transpiler`. Read them there. The views add these rules:

6. **[UE] Match the export macro to the folder.** The `<MODULE>_API` macro must name the module the file is written into
   (`Source/<Module>/`). Otherwise the class is exported from a module it does not live in, and the link fails.
   (`GS/blueprint-transpiler/BlueprintTranspilerView/helpers.ts:9-28`)
7. **[N] Fidelity ladder.** "Written" proves only that the bytes landed. "Compiles" needs a real compile verdict. If the compile
   bridge is unreachable, the result is unverified, not a pass. If the module is not in the build, nothing compiles until it is
   added. (`WriteToProjectButton.tsx:61-95,127-128`)
8. **[UE] Live Coding compile timeout: 120 s.** (`WriteToProjectButton.tsx:58-59`)
9. **[N] Report what was left behind.** A refused node leaves a `// TODO` stub and a warning carrying the node id. A node that was
   never reached leaves nothing, so list it anyway, or its logic is lost without a trace. (`ResidueList.tsx:8-12,79-85`,
   `TranspilePane.tsx:19-21`)
10. **[N] Know what a clean diff covers.** A "no conflicts" result from the semantic diff covers only the dimensions it compared
    (declarations and flags). It does not prove the two versions behave the same. (`GS/blueprint-transpiler/BlueprintTranspilerView/constants.ts:17-24`, `DiffPane.tsx:127-172`)
11. **[UE] Check before a whole-file overwrite.** List the hand-written UPROPERTY/UFUNCTION members, specifiers and `.cpp`
    definitions the overwrite would delete, and offer a merge instead. (`OverwriteReview.tsx:16-18,47-49,93`)
12. **[UE] Shape of the Blueprint export.** Each variable carries PropertyFlags (`CPF_Edit`, `CPF_Net`, `CPF_RepNotify`). Graphs are
    event graphs or function graphs made of `K2Node_Event`, `K2Node_CallFunction`, `K2Node_FunctionEntry` and `K2Node_VariableSet`
    nodes, with exec pins wired through `LinkedTo`. (`GS/blueprint-transpiler/BlueprintTranspilerView/constants.ts:26-54`)
