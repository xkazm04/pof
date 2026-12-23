# Epic's MCP server in Unreal 5.8

An agent can drive an open Unreal 5.8 editor through Epic's own MCP server. It is Experimental. Poof does not use it; an agent that works
on an Unreal game can. In this repository it is registered in `.mcp.json` as `unreal-official`.

## Connect

- Plugins: **Model Context Protocol**, **Toolset Registry**, **Python Editor Script Plugin**. Then Editor Preferences, Model Context Protocol,
  **Auto Start Server** (off by default), or the console command `ModelContextProtocol.StartServer`.
- Address: `http://127.0.0.1:8000/mcp`, HTTP with server-sent events only (no stdio). The editor must be running.
- `ModelContextProtocol.GenerateClientConfig ClaudeCode` writes a `.mcp.json` into the project.
- **There is no authentication.** Keep it on the loopback address.

## Call

The server does not list every tool. It offers three: `list_toolsets`, `describe_toolset`, `call_tool`. Read the description before the call.
`call_tool` takes `{ toolset_name, tool_name, arguments }`, and `toolset_name` is the full Python module path, not the short class name.

## What Epic covers, and what it does not

Measured on 5.8.0, June 2026: 28 toolsets with more than 350 tools. Actors, scenes, Blueprints, assets, materials, data assets, UMG, PCG,
Live Coding, automation tests, config, logs, and starting and stopping PIE are covered.

| Gap | Note |
|---|---|
| A rendered frame | no screenshot tool |
| Changing GAS state | Epic's GAS tools only read attributes, effects, abilities and tags |
| Niagara | the toolset has no callable tool |
| Enhanced Input | the shipped methods were reported empty by others |
| Full Python | `execute_tool_script` is a sandbox: standard library only, files read-only |
| Animation Blueprint state machines | nothing covers them; it needs C++ in an editor module |
| Building, cooking, packaging | the server is editor-only; use the command line |

`ue/PoFToolset/` is a content-only plugin that fills the first five and a few more: `PoFViewportTools.capture_viewport`, `PoFGasTools`,
`PoFNiagaraTools`, `PoFInputTools`, `PoFScriptTools.run_python` (not sandboxed), `PoFCharacterTools`, `PoFWorldTools`
and `PoFInstancedMeshTools`. Copy it into the project's `Plugins/` folder. Its README has the details.

## Add your own tool

- **Python:** a static method tagged `@toolset_registry.tool_call` on a subclass of `unreal.ToolsetDefinition`, in the plugin's `Content/Python/`.
  After an edit run `ModelContextProtocol.RefreshTools`. Whether that is enough without a restart was not measured.
- **C++:** a static `UFUNCTION(meta = (AICallable))` on a `UToolsetDefinition`. Live Coding does not add new UFUNCTIONs, so a new tool needs an
  editor restart.
- Pass C++ GameplayEffects as class paths (`/Script/<Module>.GE_Heal`), not as asset paths.

Records of the comparison: [parity audit](../../concepts/UE/mcp-parity-audit.md), [bake-off](../../concepts/UE/mcp-bakeoff-verdict.md).
