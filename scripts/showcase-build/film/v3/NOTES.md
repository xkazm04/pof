# Poof! Behind the Build · Film v3

[Play the 90-second film](poof-behind-the-build-v3.mp4) · [Inspect 44 frames](review.jpg) · [Review the full track](review-full-timeline.mp4) · [Compare both cuts](review.html)

The cat presses Return at the start of the night. By morning, it has a film to show. It starts the projector, takes us into six games and winks from the hub of the last reel. The final keyboard belongs to the viewer.

**Release** · 1:30.000 · 2,700 frames · 1920 × 1080 · 30 fps · H.264 High 4.1 · CRF 17 · BT.709 · stereo AAC at 48 kHz. The only sound is the owner's *Pipe Polyrhythm*.

**Review only** · 1:52.000 · 3,360 frames · 1080p30 · CRF 22. The counter gives the next editor 12 bars for additional scenes. Each punch in the yellow card marks one measured kick.

Open [review.html](review.html) locally with both MP4s beside it. Switch editions to keep the current shot, or choose **Loop splice** to play from one bar before the join to one bar after it. The plot marks measured attacks over one-second RMS levels. Click or drag to seek. The player shows both the edit frame and its original track position.

| Control | Action |
| --- | --- |
| Left or Right | Step one frame. Hold Shift to step one second. |
| `[` or `]` | Move to the previous or next measured attack. |
| A colored hit button | Jump to the next attack of that type. Shift-click to go back. The paused display gives the onset in seconds on the original WAV. |

## Cut sheet

Both columns use minutes, seconds and frames at 30 fps, counting from zero. Times mark the edit or the main action. A passing object can cover a few frames on either side.

| Release | Full track | Picture |
| --- | --- | --- |
| 00:00:00 | 00:00:00 | The visor wakes. **10 AI AGENTS!** stamps in beside the cat. |
| 00:02:13 | 00:02:13 | Two hands strike the keys. Coffee steams as the clock runs from 19:08 to 08:04. The last finger hits Return. |
| 00:05:18 | 00:05:18 | Ten cables light up. Ten faces become ten games, one GPT 6.3 Astra agent each. The camera pushes into the Abbey monitor. |
| 00:09:07 | 00:09:07 | A pencil draws the bell, hero and floor of **Bells of Cinder Abbey**. The bell swings as ink and paint give way to the approved picture. The playable game runs across the tear. |
| 00:16:15 | 00:16:15 | The game fills the screen. **137 → 298 FPS** lands at 00:18:23, followed by a wrench flying across the page. |
| 00:21:29 | 00:21:29 | A bolted nameplate identifies **Knucklefall League** as the fight draws itself. The inked piston punches in time with the morning fight. The left settles on the previous evening's frame. |
| 00:29:06 | 00:29:06 | A punch turns into a snowflake. A ticket punches through on **The Last Seat Home**. It sits above the lanterns to keep both conductors visible. |
| 00:35:16 | 00:35:16 | Six passengers cross the screen. Their carriage uncovers **The Town We Tow**. Three lights switch on in a browser tab. A notebook records baked light, frame pacing and character rigs. **SAVED** hits at 00:39:18. |
| 00:41:26 | 00:41:26 | A turning page reveals the projectionist. Its fingertip trips the red switch. The camera follows the beam into the first reel. |
| 00:43:20 | 00:43:20 | **Split the Floe** cuts the ice under a rival. A second ice shelf carries **193 commits**, the most of the ten. The hydraulic saw splits the paper along the next cut. |
| 00:48:05 | 00:48:05 | **Switchback Aces** boosts through the canyon. The worst stall drops from **228 to 41 ms**. Three drawn missiles bank into the heat sink after the in-game diversion. |
| 00:52:20 | 00:52:20 | **Driftmarket** tows a windmill across the lagoon. The worst frame falls from **104 to 51 ms** overnight. The recorded tow heads away from the pier. An illustrated tug and mill complete the arrival as the music quiets. |
| 00:57:19 | 00:57:19 | A banner opens onto **Towers of the Tusklands**. The mammoth advances into the orc line. Its paper counterpart walks, fires from the tower and heals from the chapel. |
| Skipped | 01:01:21 | The review leader counts 48 low hits, four to each bar. The release jumps straight to the closed clapperboard. |
| 01:01:21 | 01:23:08 | **A Murder in Four Takes** plays by real chess rules. A bishop lands in a pool of light as the other bishop strikes on the film set. The slowest 5% of frames improve from **36 to 16 ms**. |
| 01:07:01 | 01:28:18 | **Be Me Till Midnight** was rebuilt overnight as illustrated stills after an owner's note. The flame becomes a tabletop lantern. Two pencils draw the couple, fire lights the skyline, and the actual dialogue choices return at 01:12:10. |
| 01:14:29 | 01:36:16 | The projector iris closes on the lantern. A wink opens ten game panels in a laptop. **YOUR AGENTS. YOUR MACHINE.** lands on the returning bass. |
| 01:21:03 | 01:42:20 | A pen rider crosses into the maker's room. The maker looks up. A mammoth, rocket mech and racing buggy launch through separate panels. |
| 01:23:22 | 01:45:09 | The Poof mark lands. **WHAT WILL YOU MAKE?** begins at 01:24:19 in the release. A player jumps forward with a controller. |
| 01:26:11 | 01:47:28 | **START WITH AN AGENT** holds through the tail. The music fades over the final three seconds. |

## Music and the space for a later edit

[score.py](score.py) remeasures the stereo WAV. It uses a 5 ms hop, a 1,024-sample Hann window for positive spectral flux and a 4,096-sample window for low-frequency energy. It checks for a rising low band in the 70 ms after each onset. Strong remaining flux peaks supply the snare-like accents. Some include the pipe melody. The section boundaries come from the supplied analysis. [score.js](score.js) contains every selected onset in milliseconds, its classification, band responses and the independent one-second RMS measurements.

| Full WAV, seconds | Kicks | Sharp accents | Quiet notes | Use |
| --- | ---: | ---: | ---: | --- |
| 0–15.19 | 28 | 4 | 1 | Wake, clock, screens and bell |
| 15.19–21.50 | 0 | 15 | 0 | Hold the picture and read the benchmark |
| 21.50–28.91 | 1 | 26 | 0 | Wrench, drawing and boxing |
| 28.91–54.61 | 57 | 41 | 0 | Train, notebook, projector, ice, canyon and tow |
| 54.61–58.03 | 0 | 0 | 7 | Bring the boat alongside, tie it off and lift the flag |
| 58.03–87.14 | 58 | 38 | 4 | Mammoth, 12 available bars and chess |
| 87.14–96.85 | 0 | 3 | 11 | Candle, portrait, ink, city fire and iris |
| 96.85–108.86 | 18 | 32 | 4 | Ten panels, laptop, maker, logo and invitation |
| 108.86–112 | 0 | 5 | 1 | Hold the question and release to black |

The nominal tempo is 136 BPM. The selected passage averages about 1.797 seconds per bar. The actual downbeats in seconds are **61.690, 63.495, 65.290, 67.090, 68.890, 70.685, 72.485, 74.280, 76.085, 77.875, 79.665 and 81.465**. The next downbeat is at 83.260.

[timeline.js](timeline.js) holds the edit in `reservedSlot`. Its sample boundaries are 61.690 and 83.2566667 seconds. This puts the return 3.33 ms before the measured attack and keeps the removed interval exactly 647 frames long. [music.cjs](music.cjs) removes 1,035,200 stereo sample pairs with an equal-power crossfade from 36 ms before to 3 ms after the downbeat. The track keeps its recorded speed. Trimming 13 frames of the nearly silent end, with a peak of −50.05 dBFS, makes the short edit exactly 90 seconds. The linear fade runs from 87 to 90 seconds in the release and from 109 to 112 in the review.

**To fill the slot**, replace the `leader(t)` branch in [reel.js](reel.js) and add the new footage seeks in `reelSources`. Author on the full clock from frame 1851 up to, and excluding, frame 2498. Leave the clapperboard on the return downbeat. The launch cut jumps from full-track frame 1850 to 2498. Frame 1851 in the release is therefore the first chess frame. No later scene needs moving.

### Cues in the six-game reel

These are seconds on the uncut **WAV**. The first gesture usually starts ahead of the sound so that the switch, stamp or foot lands on the attack. The player selects the closest 30 fps picture for each measurement.

| Shot | Music and action |
| --- | --- |
| Projector | At 42.750 the paw clicks the switch. The lamp catches at 43.205 and the race takes the screen at 43.655. |
| Ice | The 44.555 and 45.010 kicks stamp the count and its rank. The crack hits at 45.895. The blade comes through on 47.265. |
| Canyon | The 48.910 snap sets the gauge. Kicks at 49.065 and 49.505 mark the old and new stalls. The decoy pulses at 51.325 and 51.775 before impact at 52.225. |
| Lagoon | The 52.965 snap sets the next gauge. At 53.125 and 53.580 the frame times land. Two quiet notes at 55.380 and 55.835 split the two lines of copy. The rope catches at 56.735. |
| Mammoth | The standard rises at 57.635. The tower recoils at 59.890. The bolt reaches the lettering on the 60.175 snap. The chapel answers at 60.340 and 60.790. |
| Film set | The 83.260 downbeat replaces the one at 61.690 in the release. The bishop lands on the 85.655 snap. The slowest frames read 36 at 86.400 and 16 at 86.845. |
| Dinner | The note arrives at 90.390. Ink and paint follow the quieter 91.280 and 91.720 pulses. The print gives way to the recorded scene around 93.915. The reel closes at 96.540. |

The desk uses the same principle. At 2.420, 2.875, 3.325, 3.785, 4.240, 4.695 and 5.150 seconds, a finger is down. The white and yellow **TAP!** marks answer different hands. Two rolls near the end repeat the three marks beside the Poof logo. The first draws them beside the maker’s eyes at 103.400, 103.520 and 103.695. The second draws them at the end of the underline at 106.920, 107.070 and 107.215.

## How it works

- [comp.html](comp.html) exposes `await window.render(t)` with seconds on the requested edition. [compositor.js](compositor.js) maps this to song time, interpolates the original poses through measured accents and seeks each visible clip to the middle of a native frame. A virtual shutter takes up to 14 samples of fast graphics. The video frames and digital clock stay locked during each exposure. For impacts, the last fraction of travel finishes just before the shutter samples the contact frame. This keeps fast lettering and machinery sharp at the instant they stop.
- [studio.js](studio.js) and [booth.js](booth.js) solve the robot's elbows from shoulder and fingertip targets. The fingertip follows the rotating switch as it rocks. The lamp, reels, rollers, paw, pupils, glass reflections and desk have separate motion. [iris.js](iris.js) draws nine shared-edge blades around the final lamp.
- The six shorts share a perforated border and a title carried on a rotating reel. [floe.js](floe.js) couples two hydraulic links to the spinning blade. The crack branches at the blade and the chips leave along its tangent. [salvo.js](salvo.js) turns the three missile noses along separate curves. The smoke stays behind.
- [lagoon.js](lagoon.js) keeps the towline at a fixed length by solving for its sag as the two boats slow down. The ends follow their moorings as the hulls rise with the waves. A second rope loops over the bollard.
- [tusklands.js](tusklands.js) sets each mammoth foot down in its own phase. The ground travels at stance speed. Boot shadows and kicked pebbles follow each footfall. The bolt arcs away from the recoiling carriage, the bell swings, and the light spreads from the chapel window. [chess.js](chess.js) locks the two halves of the hinged slate to the cut and projects the bishop’s moving shadow across the board.
- [drawing.js](drawing.js) and [midnight.js](midnight.js) follow measured paths with moving pencils. Graphite strokes, spreading ink, four-color art and individual brush bristles lead to the supplied pictures or footage. The dinner plates were drawn against frame 72. The illustration layers and cutout replays are original visualizations.
- [letters.js](letters.js) contains hand-built display glyphs, ink contours, uneven baselines and offset shadows. The secondary faces are the supplied marketplace's Anton and Space Grotesk. Their licenses travel with the [fonts](fonts/). The inherited Poof art, wordmark, Ink and Crate parts remain local to this edition. I used the built-in image generator for the [new cutouts and the dinner plates](art/reel/ART.md). The prompt records include the reference and crop details.

## Measurements

[claims.cjs](claims.cjs) reads the supplied reports, logs and game histories. The 193 commits count the whole Split the Floe repository through its last run event, including the initial kit and brief. The worst frame and worst stall use `frames.max`, and the chess statistic uses `frames.p95`, the threshold of the slowest 5%. The Abbey uses `frames.fps` from the 1080p reports. Values are rounded for the captions. The station ticket rounds 709 minutes of recorded work to about 12 hours. The clock uses Prague wall time and includes the break between runs.

## Rebuild and inspect

Run these commands from the video repository. The scene uses the existing ten `src/*.mp4` clips, `../games/browser-arpg/TARGET.png`, `../report/before/jrpg-a1.jpg` and the supplied `music/pipe-polyrhythm.wav`. The renderer uses the installed Chrome, Node, FFmpeg, FFprobe, and Playwright and Sharp from the adjacent Poof checkout. Python and NumPy are needed to regenerate or check the onset analysis.

### Check a copy without the frame caches

[master.sha256](master.sha256) lists both MP4s and the 3,360 unique frame paths used for the full assembly. The release shares 2,700 of those images. `node v3/master.cjs` checks both movies. `--reference` draws a frame in Chrome, compares its PNG bytes against the recorded digest, then discards it. Times in this mode round to the nearest 30 fps frame. These checks cover the splice and the frames on both sides of the available space.

```powershell
node v3/master.cjs
node v3/render.cjs --reference --from 1849 --to 1854
node v3/render.cjs --reference --full --stills 61.667,61.7,83.233,83.267
```

The exact PNGs depend on the local Chrome build, source footage and font rasterizer. A different browser build may change pixels or PNG compression. After rebuilding the original caches, `node v3/master.cjs --cached` checks the stored images as well. For a revised edit, `node v3/master.cjs --record` writes a new list to `v3/work/master.sha256`, keeping the release reference intact.

### Recreate the films

```powershell
python v3/score.py --check
node v3/claims.cjs
node v3/music.cjs
node v3/render.cjs --stills 3.8,7.88,10.3,19.5,26.6,32,40,43.13,46.6,50.34,54.44,57.01,61.17,61.89,65.6,68.98,71.16,73.64,74.97,80.39,88 --verify
node v3/render.cjs --scale 2 --png
node v3/encode.cjs
node v3/check.cjs
node v3/play.cjs --strict
node v3/sheet.cjs --review
```

The renderer starts a temporary server if needed and stops only its own child. Use `--port 4438` for another instance, `--draft` to skip shutter sampling, or `--compare` with the original render options to check existing PNGs in reverse order. Frame ranges include the first frame and exclude the last one. The master uses lossless 3840 × 2160 frames and Lanczos downsampling before chroma subsampling. Allow about 50 GB for both frame caches.

For full-screen gameplay, [stage.js](stage.js) aligns the native 1080p pixels to pairs of pixels in each direction and compensates for the final Lanczos reduction. This keeps small game text, ropes and fur close to the original capture. The filter only runs for unscaled, stationary frames at 2× render size. Moving panels, zooms, lettering and art retain their own sampling.

For the review, render only the gap and 13 additional tail frames alongside the complete short cache. The encoder assembles the four sections in presentation order.

```powershell
node v3/render.cjs --full --from 1851 --to 2498 --scale 2 --png
node v3/render.cjs --full --from 3347 --to 3360 --scale 2 --png
node v3/encode.cjs --full
node v3/check.cjs --full
node v3/play.cjs --full --strict
node v3/review-test.cjs --all
node v3/play.cjs --player --strict
node v3/play.cjs --player --full --strict
```

For a full determinism check, run `node v3/render.cjs --check-assembly --scale 2 --png`. This opens a fresh browser, draws the entire full cut backwards and compares the PNG bytes for each frame with the corresponding image in the two caches. It leaves the caches untouched.

To test a large seek between every two frames, run `node v3/render.cjs --compare --order jump --scale 2 --png`. For the 90-second cut this advances by 1,031 positions, wrapping to the start as needed. That visits each of the 2,700 frames exactly once. Use `--order forward` to check in playback order.

For manual frame inspection, run `node serve-root.mjs`, then open the [splice](http://127.0.0.1:4430/video/v3/comp.html?frame=1851) or [reserved leader](http://127.0.0.1:4430/video/v3/comp.html?full&frame=1851). Left and Right step one frame. Hold Shift to step a second.

## Verification

- The delivered [90-second film](poof-behind-the-build-v3.mp4) is 346,858,335 bytes. FFmpeg decoded both streams to the end without error. Both exports match their entries in [master.sha256](master.sha256). The temporary frame caches have been cleared.
- Every one of the 2,700 release frames matched the original 4K PNG byte for byte when rendered with the 1,031-frame jump between seeks. In separate real-time tests, Chrome presented all 2,700 frames in order at 1920 × 1080 and in a 390 × 844 phone-sized viewport. Neither run dropped a frame.
- FFprobe reports 90.000 seconds for both release streams and 112.000 seconds for the review. The decodes contain 2,700 and 3,360 pictures with 62 and 73 keyframes respectively. All frame timestamps fall on the 30 Hz clock. Both files played directly from start to finish in the installed Chrome with zero drops during the measured pass. Every presented media timestamp matched its expected frame index.
- The independent full-track composition matched the 3,360 PNGs in the assembly in reverse order. Comparing the release against the 4K composite reduced to 1080p with the delivery filter gave a mean VMAF of 99.50 and mean SSIM of 0.9990.
- [check.cjs](check.cjs) compares 957 frames from unobstructed areas of the ten games with their expected source times. [screens.cjs](screens.cjs) also checks twenty consecutive frames on every monitor and laptop panel against the expected pictures, nearby offsets and a frozen frame. Both edits passed. The captured platform action has some repeated frames, and the final dinner choices deliberately sit over an illustrated still.
- In the two encoded movies, the 2,700 shared frames align across the splice. At 256 × 144 the mean absolute luma difference between the CRF 17 and CRF 22 versions was 0.621 on a 0–255 scale. The largest frame average was 1.231.
- I also compared 24 matched crops across six games with native 1080p renders. After H.264 encoding, the average contrast of neighboring pixels was 96% of the reference, up from 74% with browser smoothing. Each crop used the root mean square of horizontal and vertical luma differences.
- The release measures −14.8 LUFS integrated and −3.9 dBTP. Compared with the spliced stereo PCM, the AAC waveform correlation measured 0.99823 around the cut and 0.99962 during the fade. The three-second fade ends at 90.000 seconds. FFmpeg measured a peak of −90.3 dBFS in the last 100 ms of the release after decoding to 16-bit audio.
- [play.cjs](play.cjs) exercises normal playback without starting a server. Chrome autoplays a bare MP4, so the script records any startup drops before rewinding and counts every subsequent frame from zero. Add `--player` to exercise the local player. The `--strict` option also checks for skipped or repeated frame callbacks. Run strict checks with the renderer idle to avoid competition for decoding time. The review player skipped one frame of the longer movie during a background render. After moving the playhead independently of the score and retesting with the renderer idle, both films played in sequence without a drop. The player also passed seeks to all 275 release and 354 full-track attacks.

## What I would do next

For the longer cut, I would start the reserved section on the clapperboard and let the cat thread another reel. Driftmarket opens on an outbound windmill. For a live docking shot I would follow the inbound spice bakery, then cut to the illustrated windmill on a matching rope movement. For phone audiences I would test whether viewers can recall which measurements refer to frame time and which refer to frame rate after a single viewing.
