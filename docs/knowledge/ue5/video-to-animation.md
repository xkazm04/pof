# From a text prompt to a motion on the Manny skeleton

A chain that turns a generated video into an `AnimSequence` on the UE5 mannequin, headless. Run end to end on UE 5.8, June 2026, with an
RTX 4090. The scripts are in `shots/`. The generation step costs money; ask the game's owner before you run it. Without `--yes` the two
video scripts only say what they would order.

| Step | Tool | Script | Result |
|---|---|---|---|
| 1. Prompt to video | Leonardo, Hailuo 2.3 (or Veo 3) | `shots/leo_video_gen.mjs` (`shots/veo_gen.mjs`) | an mp4 of 6 to 8 s |
| 2. Video to clean frames | `ffmpeg`, then the plugin's ingest | `shots/mha_capture.py` | PNG frames outside the project |
| 3. Frames to motion | MetaHuman Animator, markerless body capture | `shots/mha_capture.py` | a sequence on the MetaHuman base skeleton |
| 4. Motion to Manny | IK Retargeter, built in Python | `shots/mha_retarget.py` | a sequence on `SK_Mannequin` |
| 4b. Attacks only | contact window measured from the motion | `shots/contact_window.py` | frames of the hit, with their basis |
| 5. Look at it | a `-game` run that plays the clip, or a preview map | `shots/veo_manny.json`, `shots/make_preview.py` | frames to read |

Steps 2 to 4 run as `UnrealEditor-Cmd <project> -run=pythonscript -script=<file> -AllowCommandletRendering`. General launch rules:
[headless-and-tests.md](headless-and-tests.md).

## Five fixes, each one a failed run

1. **`-AllowCommandletRendering`.** The body solve needs a real D3D12 device. A plain Python commandlet has none, so
   `MetaHumanPerformance.can_process()` answers False without saying why. It does not need a camera calibration.
2. **Turn face tracking off:** `perf.set_editor_property("face_tracking", False)`. It is on by default. In a combat clip the face detector
   fails on most frames, and the solve is then limited to the few frames with a face: the result is one still pose.
3. **Set the frame rate to 30 by hand.** The importer cannot read it from the mp4 and leaves 0, which blocks the solve. Set it on the capture
   data's metadata and on the `ImgMediaSource` override. First re-encode the video:
   `ffmpeg -i in.mp4 -an -c:v libx264 -pix_fmt yuv420p -r 30 -movflags +faststart out.mp4`.
4. **A new IK Retargeter has an empty op stack** and transfers nothing. Add `/Script/IKRig.IKRetargetPelvisMotionOp` and
   `/Script/IKRig.IKRetargetFKChainsOp` by path string, then `assign_ik_rig_to_all_ops` for source and target, then
   `auto_map_chains(EXACT, True)`.
5. **The Animation Blueprint takes the mesh back.** A clip that a test plays on the player mesh is dropped when the gameplay AnimBP
   sets its own mode again, and every frame shows the idle pose. Set single-node mode again before each sample.

## Measure before you look

Read each bone's **rotation range** over the clip: `AnimationLibrary.get_bone_pose_for_frame(anim, bone, frame, False).rotation.rotator()`. A good
strike moved `upperarm_r` through 55 to 75 degrees. Do not measure translation: a limb bone does not stretch, so its local
translation is always near zero, and that read as "static" twice when the motion was fine.

As a gate, compare each bone's quaternion with its own first frame (angle = `2·acos(|q0·q|)`, safe across the wrap of a rotator) over
about 40 frames, and fail the clip when no spine, clavicle or arm bone reaches 35 degrees: below that the motion did not transfer.

A captured roll or dodge is in place: the body moves and `root` stays at the origin, so the capsule would not follow. Bake the travel
in: copy the body bone keys of the active window into a new sequence, write a smooth forward curve (smootherstep, 6t⁵−15t⁴+10t³) on the
`root` track through the animation controller (`set_bone_track_keys`), then turn root motion on and force root lock off.

An attack carries its own moment of contact. Measure it with `contact_window.py` and use it; a hit time typed in by hand is a
second answer that nothing compares with the motion.

## A video the solver can follow

One person, whole body from head to feet in frame, hands visible, plain even background, even light, a camera that does not move, no other people. Say
it in the prompt: wind-up, strike, follow-through. Coherent limbs matter; a cinematic look does not. A generated start frame
(image to video) fixes the character and costs about the same as text to video.

## Leonardo's video API, as observed in June 2026

- Create with `POST /api/rest/v2/generations`: `{ model, public: false, parameters: { prompt, duration, width: 1376, height: 768, quantity: 1,
  prompt_enhance: "OFF", audio: false, guidances?: { start_frame: [...] } } }`. Models `hailuo-2_3` (text), `hailuo-2_3-fast` (start frame),
  `gpt-image-2` (the still).
- Poll with `GET /api/rest/v1/generations/{id}`; the file is in `motionMP4URL`. Delete with `DELETE` on the same address after the download.
- An unknown field is refused before anything is charged. Seen costs for 6 s: about 180 credits for text to video, 128 with a start frame,
  66 for the start frame.

## Who judges the motion

A vision model reads a strip of frames well for silhouette and pose, and badly for motion and physical plausibility. In a comparison of six
models on input pictures every mistake was a false pass, never a false fail. So the bone measurement decides, a model's score is
advice, and the owner's eye settles it. Give the model at most six frames in one sheet, evenly spaced, and compare with a clip that is
known to be good.

Background: [the spec of the capture work](../../research/metahuman-animator-video-to-anim-spec.md). Mixamo clips and retargeting are on
[animation.md](animation.md).
