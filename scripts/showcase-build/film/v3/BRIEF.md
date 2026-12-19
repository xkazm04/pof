# Film v3: 1:30 with new scenes for the games v2 had no room for

You made v2 (v2/, NOTES.md, 50 commits). The owner: "The film looks amazing", but the content barely fits and several
games are not shown. Same quality, same tone of ideas, same house style (rigged objects on the marketplace "What Poof does"
pattern, self-drawing pencil -> ink -> paint, comic lettering, the cat-helmet agent mascot, game footage playing inside the
drawn world). Work in v3/ (start from a copy of v2/; keep v2/ untouched). Commit each working step in this repo.

## Length and music
- New track: music/pipe-polyrhythm.wav (owner's choice; 112.0 s, 48 kHz stereo). Measured analysis in
  music/pipe-polyrhythm.beats.json (librosa: tempo 136 BPM, so a bar is 1.765 s; beats, onsets, RMS per second, section
  starts 0, 15.2, 21.5, 28.9, 54.6, 58.0, 87.1, 96.9, 108.9). RMS per second shows dips at ~15-21, ~55-58 and ~87-97 and the
  biggest section ~97-109, then a tail. Re-check it yourself; for method read the owner's music-video skill
  C:/Users/kazda/kiro/gravitone-gcloud/.claude/skills/music-video/SKILL.md (read-only): steps come from onsets the low band
  answers (kicks) and the flux (snares), not from a blind beat grid; count the hits per section before animating.
- The film is 90 s NOW, and must leave room for 20 s more content LATER (the full track). Do it with a musical edit:
  build the timeline against the full 112 s track, mark one ~22 s RESERVED SLOT (a whole number of bars, cut on downbeats,
  inside a high-energy section, a likely spot 58-87) that the 90 s cut skips with a clean bar-aligned splice (short
  crossfade on the downbeat), so the ending still lands on the track's final climax (~97-109) and its tail. Write the slot
  as data (timeline.js: reservedSlot {startS, endS, bars}) so a later edition can fill it without re-timing anything else.
  Deliver the 90 s cut; the 112 s timeline with the slot shown as a labelled placeholder card is a bonus for review only.
- Cuts, stamps, lettering hits and object moves land on the kicks and snares you measured. Dips are for breath (a drawn
  transition, the mascot thinking), the big section for the montage and the sign-off.

## New content (about 30 s): the games v2 had no room for, each with its achievement
Footage for all ten is in src/<id>.mp4 (1080p, 24 s, short GOP). Frames: ../report/img, concept pictures
../games/<id>/TARGET.png, covers ../covers/<id>--{hero,ensemble,collector}.png. Measured facts you may state (use no others):
| game (id) | what to show | achievement to state |
|---|---|---|
| Driftmarket (browser-strategy) | a tug tows a whole windmill across the lagoon and it docks | "Rent a building. Tow it home." worst frame 104 -> 51 ms overnight; 161 commits |
| Switchback Aces (mech-shooter) | boost through the canyon, heat sink pulls the missiles away | worst stall 228 -> 41 ms; 137 commits |
| Towers of the Tusklands (hex-tbs) | war mammoth carrying a tower and a chapel into the orc line | the tower shoots, the chapel heals; 140 commits |
| Split the Floe (wasteland-racing) | the saw cuts the ice, a slab with a rival breaks away | most commits of the ten: 193 |
| Be Me Till Midnight (decision-hero-story) | candlelit date while the city burns behind the glass | rebuilt overnight as illustrated stills on the owner's note; 1,408 fps |
| A Murder in Four Takes (battle-chess) | the bishop's murder on a film-set chessboard, real chess rules | stutter cut: slowest 5% of frames 36 -> 16 ms |
All ten: one GPT 6.3 Astra agent each, about 12 hours (about 3 on the first evening, 9 overnight), three.js in a browser tab.
Give these a sequence with an idea, not a slideshow: e.g. the mascot dealing game cases like cards, a comic page whose panels
come alive one by one on the kicks, a "Wanted"-style achievement stamp per game, a pinball/arcade score board for the
numbers. At least four of the six get their own moment with their achievement; the rest may appear in a group beat.
Keep every v2 scene (you may tighten it by a few frames to fit the bars) and keep "What will you make? / Start with an agent".

## Contract (as v2)
Deterministic render(t), 1920x1080, 30 fps, render.cjs/encode.cjs. Deliver v3/poof-behind-the-build-v3.mp4 (the 90 s cut,
H.264 CRF 17, the spliced music, 3 s fade at the end of the tail) and v3/NOTES.md (the cut with timecodes, the beat map you
used, the reserved slot, techniques, what you would do next). Render stills of every new scene, look at them, fix, commit.
Stay inside this folder, read-only elsewhere; never kill processes by name; only CC0/MIT assets or your own.
