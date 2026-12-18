# Film v2: bring the custom layer up to the marketplace's "What Poof does" quality

You are the motion designer and graphics engineer for a 60-second marketing film for Poof, an AI game studio.
Work in this folder (C:/Users/kazda/kiro/poof-showcase/video, its own git repo; commit each working step).
Nobody will answer questions: decide, build, render, look, improve.

## What exists (v1, watch it first)
- poof-made-in-one-night.mp4: the v1 film (1080p30, 60 s). Built by comp.html (a frame-exact compositor: window.render(t)
  draws the film at time t, seeks every visible clip) and render.cjs (renders 1,800 JPEG frames through installed Chrome;
  `node render.cjs --stills 5,20` for stills). serve-root.mjs serves C:/Users/kazda/kiro/poof-showcase on :4430 (start it,
  kill only your own PID). Music: music/music1.mp3 (ElevenLabs, quiet until the hit at ~9 s, steady drive, drop near 50 s,
  calm tail). Mux: ffmpeg frames + music with a 3 s fade-out.
- Footage: src/<game>.mp4 (1080p, short GOP, for seeking). Frames, concept pictures and covers:
  ../report/img, ../report/before (last evening's frames), ../games/<id>/TARGET.png (approved concept), ../covers/.
- The story stays: Video 3, "Behind the build": 10 AI agents, one night, 10 games; one approved picture becomes a playable
  game; 137 -> 298 fps (Bells of Cinder Abbey, measured); last evening vs this morning; know-how kept for the next game;
  your agents, your machine; What will you make? Start with an agent. No narration. Only measured numbers.

## The owner's verdict on v1, the three things to fix
1. THE CUSTOM LAYER IS THE BIGGEST GAP. The intro, outro and transitions are one static picture with a slow zoom. The
   marketplace's "What Poof does" section reached far higher quality and animation, and that is the pattern to adopt: full
   control over the OBJECTS inside the picture, each animated for the film's purpose, combined with the game footage.
   Study it in C:/Users/kazda/kiro/pof/apps/marketplace (read-only for you):
   - the Crate: src/crate/ (engine.ts WebGL, scenes.ts, story.ts, artManifest.json) with ~80 separately cut-out objects in
     public/art/crate/*-l.webp (characters, props, machines) animated as parts on a paper stage;
   - Ink to Life (made by GPT 6.3 Astra): src/ink/ (InkRuntime, runtime/, scenes.ts, ink.css) and public/art/ink/, where an
     object moves through stages: <name>-draft (sketch) -> <name>-model -> <name> (final), drawn on with ink reveals.
   Run it if useful: `npm --prefix C:/Users/kazda/kiro/pof/apps/marketplace run dev` (port 3002) and open /what-poof-does/
   headless; stop it after. You may reuse its art files and port its techniques (shaders, reveal masks, parallax, rigs) into
   the film; do not edit the marketplace.
   Build the intro, the transitions and the outro from separate layers and objects you generate (image_gen in the same ink
   house style, flat backgrounds keyed to alpha, or parts drawn as SVG/canvas): characters with parts that move (heads,
   arms, robot arms typing, monitors switching on one by one, a clock running from 19:08 into morning, panels sliding,
   lettering stamped in, ink splashes, speed lines, halftone), parallax depth, purposeful motion timed to the music. The
   game footage plays INSIDE the drawn world where it helps (on the monitors, in panels, through a torn page), not only
   as full-frame cuts.
2. BEFORE/AFTER COMPARISONS ARE NOT IMPRESSIVE. The left (static) side must come alive: animate it like hand drawing,
   from a blueprint or pencil sketch into the final art style (Ink's draft -> model -> final idea, line draw-on, flat fill,
   shading), while the right side keeps playing the running game as now. Do this for "from one approved picture to a
   playable game" and for "last evening vs this morning".
3. TYPOGRAPHY. Letter spacing is too tight and sticky, and the lettering has none of the comic-book feel some parts of the
   marketplace reached. Study the marketplace's lettering (shelf headlines, the Crate captions, Ink titles: skew, outlines,
   offset shadows, hand-lettered caption boxes, underline swashes, starbursts, SFX words) and design proper comic lettering
   for the film: spacing that breathes, hierarchy, caption boxes and SFX that feel drawn. Fonts: Google Fonts or the
   marketplace's own (apps/marketplace/src/fonts). Keep text legible at 1080p and on a phone.

## Contract
- Keep the deterministic contract: everything is a function of t, so render.cjs can export frames. Put v2 in v2/ (its own
  comp file and art; reuse render.cjs with a --page argument or a copy).
- 60 s, 1920x1080, 30 fps, music1.mp3 timing (cuts on the hit at ~9 s and around the drop near 50 s).
- Deliver v2/poof-behind-the-build-v2.mp4 (H.264, crf ~17, music muxed, 3 s fade) and v2/NOTES.md (what each scene does,
  techniques, what you would do next). Look at your own frames all the time: render stills of every scene, open them, fix.
- Stay inside this folder plus read-only access elsewhere; never kill processes by name; only CC0/MIT assets or your own.
