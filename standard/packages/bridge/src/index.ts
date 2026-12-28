/**
 * `@pof-std/bridge` - Poof Bridge, the helper a player runs on their own computer so a browser
 * game's host page can use the player's own Claude Code or Codex subscription (`pof.bridge/1`).
 * Node only. Run it with `node standard/packages/bridge/src/cli.ts`.
 */
export {
  BRIDGE_VERSION,
  DEFAULT_PORT,
  createBridgeHandler,
  isAdmittedPeer,
  startBridgeServer,
  type BridgeHandler,
  type BridgeServerOptions,
  type RunningBridge,
} from './server.ts';
export { PairingCodes, randomCode, type PairAttempt, type PairingCodeOptions } from './pairing.ts';
export {
  DeviceStore,
  bridgeHome,
  jsonFile,
  memoryBackend,
  sha256Hex,
  type BridgeConfigFile,
  type DeviceRecord,
  type DeviceStoreOptions,
  type DevicesFile,
  type JsonBackend,
} from './devices.ts';
export { Semaphore, SlidingWindowLimiter, type Take } from './limits.ts';
export { NEUTRAL_SYSTEM, flattenMessages, parseJsonAnswer, promptChars, type FlatPrompt } from './prompt.ts';
export {
  probeVersion,
  providerError,
  type BridgeProviderPlugin,
  type ProviderAvailability,
} from './providers/types.ts';
export { childEnv, findOnPath, killTree, quoteWindowsArg, runChild, withTempDir, type ChildResult, type ChildSpec } from './providers/spawn.ts';
export { CLAUDE_STRIP_ENV, claudeArgs, claudeCodeProvider, parseClaudeResult } from './providers/claudeCode.ts';
export { CODEX_DISABLED_FEATURES, codexArgs, codexProvider, parseCodexEvents, type CodexEvents } from './providers/codex.ts';
export { lanAddresses, runCli, serveFlags } from './main.ts';
