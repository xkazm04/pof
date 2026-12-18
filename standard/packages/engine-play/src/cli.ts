#!/usr/bin/env node
/**
 * `node standard/packages/engine-play/src/cli.ts <gameDir> [--port N] [--lan]`
 *
 * Node 22.18+/24 strips TypeScript types by default, so this runs as is. Exit 1 with the
 * manifest's parse issues when `<gameDir>/game.poof.json` is not a valid `pof.engine-game/1`.
 */
import { parseArgs } from './args.ts';
import { createPlayServer } from './server.ts';

const args = parseArgs(process.argv.slice(2));
if (!args.ok) {
  process.stderr.write(`${args.error}\n`);
  process.exit(1);
}
const r = await createPlayServer(args.value);
if (!r.ok) {
  process.stderr.write(`poof-play: refused ${args.value.gameDir}:\n${r.problems.map((p) => `  - ${p}`).join('\n')}\n`);
  process.exit(1);
}
const s = r.server;
process.stdout.write(`poof-play: ${s.game.title} (${s.game.id} ${s.game.version})\n`);
for (const u of s.local) process.stdout.write(`  local:   ${u}\n`);
if (args.value.lan) {
  for (const u of s.network) process.stdout.write(`  LAN:     ${u}   <- open this on the phone (same Wi-Fi)\n`);
  if (s.network.length === 0) process.stdout.write('  LAN:     no network address found\n');
  process.stdout.write('  note: a LAN http:// page is not a secure context (no crypto.subtle, no service worker); the bridge URL defaults to this host on port 47321.\n');
}
const stop = (): void => {
  void s.close().then(() => process.exit(0));
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
