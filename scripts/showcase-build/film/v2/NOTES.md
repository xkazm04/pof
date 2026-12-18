# Poof! Behind the Build

[Play the film](poof-behind-the-build-v2.mp4) · [See 24 frames from the encode](review.jpg)

60 seconds, 1,800 frames at 30 fps. The only sound is the supplied music. The same keyboard gesture opens and closes the story. The agent hits Return to wake the ten screens. In the last shot, the maker’s hands are on the keys.

## The cut

Times are seconds from the first frame. The foreground wipes overlap these boundaries.

| Time | Picture and movement |
| --- | --- |
| 0–2.4 | A visor wakes up. The agent blinks, focuses and starts work as the letters in **10 AI AGENTS!** hit the page one by one. |
| 2.4–5.35 | The camera pulls back. Two mechanical arms strike different keys, coffee steams and the city changes from night to morning. The clock runs from **19:08** to **08:04**. The last finger hits Return. |
| 5.35–9.6 | The monitor wall crosses the desk. A pulse travels along each of ten cables. Each tube wakes with a scan line, a different expression and its own running game. The camera pushes through the Abbey monitor on the first full beat. |
| 9.6–16.8 | A pencil draws the bell, rings and hero. Ink pools and the bell swings twice as color floods the page. A dry brush uncovers the approved picture. Bells of Cinder Abbey plays on the other side of a moving tear. |
| 16.8–22.8 | The same shot expands to full frame. The **137** reading moves aside for the arrow and **298 FPS** lands at 19.2 seconds. A wrench-carrying agent sweeps red and black ink across the cut. |
| 22.8–30 | The little drawing agent traces Knucklefall League. The inked piston retracts and strikes in time with the morning fight, then the panel resolves to last evening’s actual frame. The finishing punch becomes a spinning snow crystal, then flurries on the station platform. |
| 30–36 | A ticket for The Last Seat Home gets punched. A magnifier flashes, a book page turns, a stopwatch ticks, pages fly, fists rise and a passenger points the way. The coach clears to reveal a second railway car. |
| 36–43.2 | A spiral notebook opens over live gameplay. A swinging light, stopwatch and walking figure show three reusable techniques. The stamp hits **SAVED** at 40.2 seconds. A page flies across the lens. |
| 43.2–49.8 | Ten agent portraits give way to ten playing games in the laptop. The pullback lands as the bass drops at 48 seconds. **YOUR AGENTS. YOUR MACHINE.** A small agent points to the screen. A second one rides a fountain pen and draws a red stroke across the cut. |
| 49.8–60 | The maker glances down, blinks and looks up with a widening grin. A mammoth, rocket mech and racing buggy break out of the laptop in three hinged panels. A player with a controller jumps forward. **WHAT WILL YOU MAKE?** and **START WITH AN AGENT** hold through the quiet tail. |

The music builds in 0.3-second steps. The first big hit is at 9.6 seconds (frame 288). The bass recedes around 48 seconds, the nib crosses the lens on the quieter accent at 49.8 and the call to action settles before the music fades.

## Building the picture

- **Stage.** [comp.html](comp.html) loads a Canvas 2D compositor. Await `window.render(t)` with time in seconds. Every pose, stroke, camera move and speck of ink comes from that time or a fixed seed. [timeline.js](timeline.js) seeks visible video elements to the middle of the selected source frames before drawing. The virtual shutter takes up to 14 samples of fast moves while the game frames and digital clock stay fixed for that exposure.
- **Puppets.** [studio.js](studio.js) projects key centers into the desk, solves both elbows from the shoulder and fingertip targets, then depresses the keycaps. The skyline, clouds, cables, books and mug move on different planes. [finale.js](finale.js) layers the maker’s wrists between the keyboard and lid. The eyes change focus behind a blink. The lower jaw pivots under the ear and the smile opens into the original drawing. The player’s boot and controller move separately. [engines.js](engines.js) moves the trunk, pennant, fist, exhaust and wheel hubs within the three panels.
- **Game screens.** [rack.js](rack.js) stores the source frame each monitor should show at eight seconds. [mosaic.js](mosaic.js) stores the in-points and crops for the ten laptop panels. The two sets of shots use different moments from each game. For example, the dinner scene cuts between two sides of the table.
- **Drawing.** [drawing.js](drawing.js) measures SVG paths so the tip follows each stroke, lifts and lands again. Staggered graphite masks, a dark ink pass, four-color studies and a bristle mask reveal the source image. [accents.js](accents.js) isolates the bell and piston from the ink drawings, restoring the arch and fence behind them as they move. The intermediate images are illustrations. The last layer in each comparison uses the supplied original, cropped for the moving panel. [compare.js](compare.js) keeps the live side in motion throughout.
- **Type.** [letters.js](letters.js) draws the display capitals and numbers as paths, with varied baselines, spacing, slant, keylines, highlights and offset shadows. Anton and Space Grotesk from the marketplace handle captions and small type. The brush marks, bursts, speed lines and halftones are drawn in [ink.js](ink.js).
- **Art.** The new transparent cutouts and the two pairs of drawing studies live in [art](art/). [Object prompts](art/ART.md) and [study prompts](art/STUDIES.md) record the image generation work. The wordmark is Poof’s. The 23 Poof props in [art/press](art/press/) come from the supplied marketplace. The cat, cloud, laptop and player are from Ink to Life. The other 19 use the Crate’s large variants. The local font licenses are in [fonts](fonts/).

## What the numbers mean

Run `node v2/claims.cjs` from the video repository to check the figures against the neighboring showcase files. It reads the logs, both reports and the ten local Git histories.

- The wall clock shows Prague time from the first recorded build start to the last overnight event. The hands accelerate for the film.
- **1,303** counts commits across the ten games during the overnight run only, starting at 22:55 and ending at each game’s last event. The earlier evening builds are excluded.
- **About 12 hours** is the sum of four logged turns for The Last Seat Home, 709 minutes rounded to hours. The elapsed time on the clock includes the break between runs.
- **137 → 298 FPS** is the value of `frames.fps` in the evening and morning `data/browser-arpg.json` reports at 1080p. These are game measurements. The movie itself plays at 30 fps.

## Render locally

Run from the video repository in the original showcase checkout. The renderer uses Node, the installed Google Chrome and the sibling Poof checkout’s Playwright and Sharp packages. FFmpeg and FFprobe must be on PATH. The inputs are `src/*.mp4`, `music/music1.mp3`, `../games/browser-arpg/TARGET.png` and `../report/before/jrpg-a1.jpg`.

```powershell
node v2/render.cjs --stills 1.2,3.2,8.2,10.7,13.2,19.2,24.3,28.3,32,36,41,44.6,48.7,49.8,55.6 --verify
node v2/render.cjs --scale 2 --png
node v2/encode.cjs
node v2/check.cjs
node v2/sheet.cjs --review
```

For frame inspection, run `node serve-root.mjs` and open [frame 576](http://127.0.0.1:4430/video/v2/comp.html?frame=576) in Chrome. Use Left and Right for a frame, or hold Shift to move by a second. The tab title and URL follow the displayed picture. The F numbers on the review sheet start at zero.

The renderer reuses a running showcase server on port 4430 or starts its own child and closes only that child. Use `--port 4438` for a separate render. `--draft` skips the shutter for quick previews. `--verify` renders again in reverse order and compares hashes. To check a finished cache without modifying it, run `node v2/render.cjs --scale 2 --png --compare` with the final source. This reads the frames in reverse order in a fresh Chrome session and checks SHA-256 digests. To repair part of a render, add `--from 288 --to 504` to replace frames 288 through 503. Use `--resume` only with the same settings and unchanged sources.

The master uses 3840 × 2160 lossless PNGs, downsampled to 1920 × 1080 with Lanczos before H.264 encoding at CRF 17, High Profile, Level 4.1. Keyframes mark the main cuts and are spaced at most two seconds apart for scrubbing. The MP4 uses explicit BT.709 tags, 4:2:0 color and stereo AAC at 256 kb/s. The mux keeps the original song at its original level and applies a linear fade from 57 to 60 seconds. Frame caches and test renders are ignored by Git. Allow about 30 GB for a 4K frame cache.

## Checking the export

The delivered MP4 is 216,737,511 bytes. Both streams measure 60.000 seconds. All 1,800 frames decoded with the expected timestamps. The 38 keyframes are at most 60 frames apart. Neither comparison showed a timing discrepancy, and all twenty game feeds across the two shots matched their scheduled clips. The final three seconds of stereo audio matched the faded music with a waveform correlation of 0.99976.

[check.cjs](check.cjs) decodes every picture. It samples 178 frames on the live side of each comparison and checks their timing against the source captures. [screens.cjs](screens.cjs) maps screen positions back into the game footage for two 20-frame intervals starting at 8 and 44.6 seconds. It compares all ten screens in each interval against the expected footage, a frozen first frame and nearby time offsets. The audio test compares both channels with a faded copy of the source song. If a clip or its timing changes, update the corresponding reference in these checks.

## What I would do next

I would first try a narrower ticket at the station. The current one briefly overlaps the nearer conductor’s face. I would compare the two at phone width, checking that the title and time still read in one glance. The gameplay keeps the capture’s occasional repeated frames, most visible on the platform. For a smoother version I would recapture that encounter at a steady 30 fps.

I would also test the film muted with people who have never seen Poof, then ask what changed overnight and what they would do first. For a vertical cut I would stack the comparisons so the drawing and playable character both stay visible.
