# AGENTS.md: Poof

**To start a NEW game from a marketplace genre:** follow [START.md](START.md).

**Bringing a user's game into Poof?** Read [docs/agents/bring-a-game-into-poof.md](docs/agents/bring-a-game-into-poof.md)
first: start Poof on port 3001, connect its MCP tools, then follow `poof_status_guide`.

**Developing Poof itself?** Read `.claude/CLAUDE.md`, the root `CLAUDE.md` and `docs/README.md`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
