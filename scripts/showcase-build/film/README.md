# Showcase film tooling

The 60-second "Behind the build" film (2026-12-18) was made with these four files, working in `poof-showcase/video`.
The showcase folder is `poof-showcase` beside this checkout, or `POOF_SHOWCASE_ROOT` (`../roots.mjs`). Run `capture.cjs` and
`serve-root.mjs` from here; `render.cjs` writes beside itself, so copy it next to `comp.html` and set `POOF_REPO` to this checkout.
1. `capture.cjs <id...>`: 1080p gameplay through a CDP screencast of each built game's `?autoplay=1` (serve.mjs on :4400 must run), then constant 30 fps H.264.
   Re-encode for editing with short GOPs (`-g 4 -bf 0`) into `video/src/`, or per-frame seeking is slow.
2. `serve-root.mjs`: a range-capable static server rooted at poof-showcase (Python's http.server stalls on parallel video ranges).
3. `comp.html`: a frame-exact compositor. `window.render(t)` draws the film at time t and seeks every visible clip; scenes, cuts and stamps are in one table, timed to the music.
   Art: Codex image_gen in the marketplace's ink style (intro, outro, a brush stroke and a starburst, keyed to alpha with sharp).
4. `render.cjs [--stills 1,9.5]`: renders 1,800 JPEG frames (needs installed Chrome for H.264), then ffmpeg joins them with the ElevenLabs track (POST /v1/music, music_v1, 60 s, no vocals).

## v2 (2026-12-18)

`v2/` is the Codex (GPT 6.3 Astra, xhigh) rebuild driven by `v2/BRIEF.md` through `scripts/showcase-build/lane.mjs`: layered, rigged art on the marketplace "What Poof does" pattern, self-drawing comparisons and comic lettering. Its art (25 MB) and full history stay in C:/Users/kazda/kiro/poof-showcase/video (own git repo); NOTES.md lists scenes and techniques.
