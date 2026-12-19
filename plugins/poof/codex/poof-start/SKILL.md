---
name: poof-start
description: Start a new game with Poof. Use when the user wants to make a game with Poof, start a new game from a genre (visual novel, platformer, horror, strategy and so on), or arrived from the Poof marketplace with a "Start with an agent" sentence. Not for working on Poof's own source code.
---

# Start a game with Poof

This skill sets up a light copy of Poof (the `standard` packages and `docs/knowledge` from
https://github.com/xkazm04/pof) and starts the user's game from a genre starter. The steps live
in one place, `START.md` in that repo. Follow it; do not work from memory.

## What to do

1. **Read START.md first.**
   - If a local Poof copy already exists at `~/poof`, read `~/poof/START.md`.
   - Otherwise fetch it from
     `https://raw.githubusercontent.com/xkazm04/pof/master/START.md` and read all of it.
2. **Know the genre.** If the user did not name one, ask which kind of game they want. The
   genres on offer are listed in `standard/starters/index.json` of the Poof copy (START.md says
   how to show them). Ask once, then carry on.
3. **Follow START.md step by step**: it covers the requirements check, the light copy, the
   install, creating the game in its own folder, and opening it to play.
4. **Play first, then shape.** Let the user play the starter before changing anything. Only then
   ask the shaping questions START.md describes, and change the game after each answer.
5. **Never edit inside the Poof copy.** The user's game lives in its own folder; Poof stays
   untouched so it can be updated.

If START.md and this skill disagree, START.md wins. If a step fails, tell the user what failed
and why, in plain words, before trying anything else.
