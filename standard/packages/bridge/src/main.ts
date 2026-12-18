/**
 * The `poof-bridge` command line.
 *
 *   serve [--port 47321] [--lan] [--allow g1,g2] [--timeout-ms 60000] [--rate 20] [--concurrency 2]
 *   devices                 list paired devices
 *   revoke <device>         unpair a device by id or name (reaches its in-flight call within 2 s)
 *   allow <g1,g2> | --all   keep a game allow list (or drop it: every game may call)
 *
 * State lives in `$POOF_BRIDGE_HOME` or `~/.poof/bridge` (devices.json, config.json).
 */
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { Slug } from '@pof-std/contracts';
import { DeviceStore, bridgeHome, jsonFile, type BridgeConfigFile, type DevicesFile } from './devices.ts';
import { PairingCodes } from './pairing.ts';
import { claudeCodeProvider } from './providers/claudeCode.ts';
import { codexProvider } from './providers/codex.ts';
import { BRIDGE_VERSION, DEFAULT_PORT, isAdmittedPeer, startBridgeServer } from './server.ts';

const USAGE = `poof-bridge ${BRIDGE_VERSION}: lets a browser game use your own Claude Code or Codex subscription.

  serve [--port ${DEFAULT_PORT}] [--lan] [--allow game1,game2] [--timeout-ms 60000] [--rate 20] [--concurrency 2]
  devices
  revoke <device-id-or-name>
  allow <game1,game2> | allow --all`;

function flag(args: readonly string[], name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
}

function intFlag(args: readonly string[], name: string, fallback: number): number {
  const v = flag(args, name);
  if (v === undefined) return fallback;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) throw new Error(`--${name} must be a non-negative integer, got "${v}"`);
  return n;
}

function gameList(raw: string): string[] {
  const ids = raw.split(',').map((s) => s.trim()).filter(Boolean);
  for (const id of ids) if (!Slug.safeParse(id).success) throw new Error(`"${id}" is not a game id (slug)`);
  return ids;
}

/** Private IPv4 addresses of this machine's network interfaces. */
export function lanAddresses(): string[] {
  return Object.values(networkInterfaces())
    .flat()
    .filter((n) => n !== undefined && n.family === 'IPv4' && !n.internal && isAdmittedPeer(n.address))
    .map((n) => n!.address);
}

function stamp(): string {
  return new Date().toLocaleTimeString();
}

export async function runCli(argv: readonly string[], out: (line: string) => void = (l) => process.stdout.write(`${l}\n`)): Promise<number> {
  const [command = 'serve', ...rest] = argv[0]?.startsWith('--') ? ['serve', ...argv] : argv;
  const home = bridgeHome();
  const devicesFile = jsonFile<DevicesFile>(join(home, 'devices.json'));
  const configFile = jsonFile<BridgeConfigFile>(join(home, 'config.json'));
  const devices = new DeviceStore(devicesFile);

  if (command === 'help' || command === '--help' || command === '-h') {
    out(USAGE);
    return 0;
  }
  if (command === 'devices') {
    const list = devices.list();
    if (list.length === 0) out('No paired devices.');
    for (const d of list) out(`${d.id}  "${d.name}"  paired ${d.createdAt}  expires ${d.expiresAt}`);
    return 0;
  }
  if (command === 'revoke') {
    const target = rest[0];
    if (!target) {
      out('usage: revoke <device-id-or-name>');
      return 2;
    }
    const gone = devices.revoke(target);
    out(gone.length === 0 ? `No device "${target}".` : `Unpaired ${gone.map((d) => d.id).join(', ')}.`);
    return gone.length === 0 ? 1 : 0;
  }
  if (command === 'allow') {
    if (rest[0] === '--all') {
      configFile.write({ version: 1 });
      out('Every game may call this bridge.');
      return 0;
    }
    if (!rest[0]) {
      const allow = configFile.read()?.allow;
      out(allow === undefined ? 'Every game may call this bridge.' : `Allowed games: ${allow.join(', ') || '(none)'}`);
      return 0;
    }
    const current = configFile.read()?.allow ?? [];
    const allow = [...new Set([...current, ...gameList(rest[0])])];
    configFile.write({ version: 1, allow });
    out(`Allowed games: ${allow.join(', ')}`);
    return 0;
  }
  if (command !== 'serve') {
    out(USAGE);
    return 2;
  }

  const flagAllow = flag(rest, 'allow');
  const pinnedAllow = flagAllow === undefined ? undefined : gameList(flagAllow);
  const lan = rest.includes('--lan');
  const hosts = ['127.0.0.1', ...(lan ? lanAddresses() : [])];
  const port = intFlag(rest, 'port', DEFAULT_PORT);
  const timeoutMs = Math.max(5_000, intFlag(rest, 'timeout-ms', 60_000)); // a tiny timeout is a misconfiguration, floored
  const callsPerMinute = intFlag(rest, 'rate', 20);
  const concurrency = Math.max(1, intFlag(rest, 'concurrency', 2));
  const pairing = new PairingCodes({
    onCode: (code, expiresAt) =>
      out(`[${stamp()}] Pairing code: ${code.slice(0, 3)} ${code.slice(3)}  (single use, valid until ${new Date(expiresAt).toLocaleTimeString()})`),
  });
  const bridge = await startBridgeServer({
    port,
    hosts,
    providers: [claudeCodeProvider(), codexProvider()],
    devices,
    pairing,
    allowedGames: () => pinnedAllow ?? configFile.read()?.allow,
    timeoutMs,
    callsPerMinute,
    concurrency,
    log: (line) => out(`[${stamp()}] ${line}`),
  });
  out(`Poof Bridge ${BRIDGE_VERSION} listening on ${bridge.urls.join(', ')}`);
  const allow = pinnedAllow ?? configFile.read()?.allow;
  out(allow === undefined ? 'Every game may call (restrict with --allow or `allow`).' : `Allowed games: ${allow.join(', ') || '(none)'}`);
  if (lan && hosts.length === 1) out('No private LAN address found; serving on this computer only.');
  const rotate = setInterval(() => pairing.current(), 10_000); // prints a fresh code when the last one expired
  await new Promise<void>((resolve) => {
    const stop = (): void => {
      clearInterval(rotate);
      out('Stopping: cancelling in-flight calls.');
      void bridge.close().then(resolve);
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  });
  return 0;
}
