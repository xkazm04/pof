# Scripts an agent can use to make and check assets

Poof itself makes no assets. These scripts stayed in this repository because they run without Poof. Every script prints markers
(`POF_..._DONE=`, `POF_..._ERROR=`): judge a run by them, not by the exit code, because Blender closes noisily. The header of each file has its full
arguments.

**Where the result goes.** A finished asset that the game uses goes into the game's own folder. A concept, a reference or a capture goes to
`~/.pof/games/<id>/`. Report both to Poof ([project-status.md](../architecture/project-status.md), "Two homes for files").

**Money and licences.** A script marked "paid" spends the owner's credits, and one marked "starts agents" uses the owner's agent
allowance: ask first. Those do nothing without `--yes`: they print what they would do and end with code 4
(`scripts/consent.mjs`). Add `--yes` only after the owner's yes. Hunyuan3D may not be used in a shipped game.

## Pictures

| Script | Does | Needs |
|---|---|---|
| `scripts/visual-gen/pof_leonardo.mjs` | text to picture with Leonardo, then deletes the copy in the cloud | paid, `LEONARDO_API_KEY` |
| `scripts/visual-gen/pof_txt2img.py` | text to picture on this machine | a GPU |
| `scripts/showcase-concepts/codex-draw.mjs` | a queue of pictures drawn by the Codex CLI, resumable | starts agents, a Codex login |
| `scripts/visual-gen/pof_vlm_batch.py` | a local vision model scores many pictures from a list | a GPU |

## Meshes

Blender scripts run as `blender --background --factory-startup --python <script> -- <args>`: a process of their own, never the owner's open Blender.

| Script | Does |
|---|---|
| `scripts/visual-gen/pof_trellis.py` | picture to textured mesh, with a face budget. MIT licence, about 24 GB of GPU memory |
| `scripts/visual-gen/pof_triposr.py`, `pof_hunyuan.py` | picture to shape without texture. Hunyuan3D: not for commercial use |
| `scripts/visual-gen/pof_mesh_critique.py` | health of a mesh: holes, loose parts, counts, size. No GPU, no cost. Run it first |
| `scripts/visual-gen/pof_mesh_views.py` | pictures of a mesh from all sides, plus an unlit pass for its colours |
| `scripts/visual-gen/pof_vlm_critique.py` | a local vision model scores a render and names defects |
| `scripts/visual-gen/pof_mesh_finish.py` | dense mesh to a game mesh: decimate, unwrap, bake maps |
| `scripts/visual-gen/pof_mesh_split.py` | one file with several objects to one file per object |
| `scripts/visual-gen/pof_decimate_rigged.py` | fewer triangles on a rigged mesh, skin kept |
| `scripts/visual-gen/pof_mesh_seethrough.py` | poses a rigged character and measures where you can see inside it |
| `scripts/visual-gen/pof_glb_to_fbx.py`, `pof_fbx_convert.py` | rigged glb to an FBX Unreal accepts; FBX to glb |
| `scripts/visual-gen/pof_sprite_render.py` | rigged model to sprites in 8 directions from one fixed camera |
| `tools/asset-gen/blender_sword.py` | a sword from measured proportions, with grip origin and sockets |

## Motion

| Script | Does |
|---|---|
| `scripts/visual-gen/pof_anim_filmstrip.py` | renders frames of an animated glb |
| `scripts/visual-gen/ardy/` | ARDY motion files (`.npz`) to BVH and FBX, filmstrips, and `pof_loop_closure.py`, which measures in millimetres whether a clip loops |
| `shots/` | video to motion on Unreal's Manny: [video-to-animation.md](../knowledge/ue5/video-to-animation.md). `leo_video_gen.mjs` and `veo_gen.mjs` are paid and need `--yes` |

## Sound, lists, other agents

| Script | Does |
|---|---|
| `scripts/voice/readback.py` | writes down what a speech file really says, to compare with the line |
| `scripts/asset-needs.ts` | which assets a design still needs: [asset-needs.md](../asset-needs.md) |
| `scripts/codex/dispatch.ts` | gives a task to the Codex CLI in its own worktree: [prompts-and-cli.md](../architecture/prompts-and-cli.md) |
| `scripts/showcase-build/film/` | films a running browser game: see its [README](../../scripts/showcase-build/film/README.md) |

What goes wrong with generated assets in Unreal: [pitfalls.md](../knowledge/ue5/pitfalls.md). What a good studio checks:
[craft reviews](../knowledge/craft/README.md).
