'use strict';
/**
 * The floor under every test: a test can not spend.
 *
 * It refuses, with a sentence that says what to replace,
 *   - starting `claude`, `codex`, `grok` or an engine (Unreal, Unity, Godot, Blender), by any `child_process` call,
 *   - a connection to a host that is not this machine (sockets, so `http`, `https` and `fetch`),
 *   - a connection to the running Poof on this machine (ports 3000 and 3001), unless POF_APP_ORIGIN names that port.
 *
 * It patches the real modules, so a test that mocks the starter or `fetch` never reaches it. Node processes a test
 * starts get it too, through NODE_OPTIONS. Loaded by `vitest.worker-env.ts` for the app, and by the pof-mcp tests.
 */
const childProcess = require('node:child_process');
const net = require('node:net');
const os = require('node:os');
const { syncBuiltinESMExports } = require('node:module');
const { promisify } = require('node:util');
const fs = require('node:fs');
const path = require('node:path');

const INSTALLED = Symbol.for('poof.spendFloor');
const PAID = /^(claude|codex|grok|unrealeditor(-cmd)?|ue4editor(-cmd)?|unity( hub)?|godot[\w.-]*|blender)$/i;
const SHELLS = /^(cmd|powershell|pwsh|bash|sh|zsh)$/i;
/** A CLI started as `node <its script>`. */
const PAID_SCRIPT = /[\\/]@(openai[\\/]codex|anthropic-ai[\\/]claude-code)[\\/]|^@(openai\/codex|anthropic-ai\/claude-code)/i;
const LIVE_PORTS = new Set([3000, 3001]);

const programName = (path) => String(path).replace(/^.*[\\/]/, '').replace(/\.(exe|cmd|bat|ps1|com|sh)$/i, '');

/** The words of one command line, split into the commands it chains; quotes keep a path together. */
function commandsIn(line) {
  const commands = [[]];
  for (const m of String(line).matchAll(/"([^"]*)"|'([^']*)'|([&|;\r\n]+)|([^\s"'&|;]+)/g)) {
    if (m[3] !== undefined) commands.push([]);
    else commands[commands.length - 1].push(m[1] ?? m[2] ?? m[4]);
  }
  return commands;
}

/** The word of `words` (program first) that would start a paid program, or null. */
function paidIn(words) {
  let i = 0;
  while (i < words.length && /^(call|start|exec|&|env|\w+=.*)$/i.test(words[i])) i++;
  if (i >= words.length) return null;
  const name = programName(words[i]);
  const rest = words.slice(i + 1);
  if (PAID.test(name)) return words[i];
  if (/^(node|npx|bun)$/i.test(name)) return rest.find((w) => PAID_SCRIPT.test(w)) ?? null;
  if (SHELLS.test(name)) {
    const at = rest.findIndex((w) => /^([-/](c|k)|-command)$/i.test(w));
    return at < 0 ? null : paidInLine(rest.slice(at + 1).join(' '));
  }
  return null;
}

function paidInLine(line) {
  for (const words of commandsIn(line)) {
    const found = paidIn(words);
    if (found) return found;
  }
  return null;
}

/**
 * A bare name that no folder of the child's PATH holds can not start at all, so it is left to fail as it would: a test
 * of "the CLI is not installed" empties the PATH. A name with a folder in it is always refused.
 */
function canStart(program, options) {
  if (/[\\/]/.test(program)) return true;
  const env = (options && options.env) || process.env;
  const paths = Object.keys(env).filter((k) => k.toUpperCase() === 'PATH').map((k) => env[k]);
  const dirs = [String((options && options.cwd) || process.cwd()), ...(paths.length ? paths : [process.env.PATH]).join(path.delimiter).split(path.delimiter)];
  return dirs.some((dir) => dir && ['', '.exe', '.cmd', '.bat', '.ps1', '.com'].some((ext) => fs.existsSync(path.join(dir, program + ext))));
}

function refuseStart(program, shown) {
  throw new Error(
    `A test may not start ${program} (asked: ${String(shown).slice(0, 160)}): it costs money or opens an engine. ` +
    'Replace the starter first, e.g. vi.mock(\'node:child_process\') or the function that starts it.',
  );
}

/** `(command, args?, options?)` of the spawn family, or `(line, options?)` of exec. Throws when it may not start. */
function check(isLine, command, args, options) {
  const list = Array.isArray(args) ? args.map(String) : [];
  const shown = [command, ...list].join(' ');
  const asLine = isLine || Boolean(options && options.shell);
  const found = asLine ? paidInLine(shown) : paidIn([String(command), ...list]);
  if (found && canStart(found, options)) refuseStart(programName(found), shown);
}

/** A child given its own environment still gets the floor. */
function withFloorEnv(options) {
  if (!options || !options.env) return options;
  return { ...options, env: { ...options.env, NODE_OPTIONS: nodeOptions(options.env.NODE_OPTIONS) } };
}

function nodeOptions(current) {
  const flag = `--require "${__filename.replace(/\\/g, '/')}"`;
  return !current ? flag : current.includes(flag) ? current : `${current} ${flag}`;
}

/** `fork` starts `execPath` (node) with the module; the call above would only see the module's path. */
function guardFork(original) {
  return function (modulePath, ...rest) {
    const at = rest.findIndex(isOptions);
    const args = Array.isArray(rest[0]) ? rest[0] : [];
    check(false, (at >= 0 && rest[at].execPath) || process.execPath, [String(modulePath), ...args]);
    if (at >= 0) rest[at] = withFloorEnv(rest[at]);
    return original.call(this, modulePath, ...rest);
  };
}

const isOptions = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function guard(original, isLine) {
  const wrapped = function (command, ...rest) {
    const at = rest.findIndex(isOptions);
    check(isLine, command, rest[0], at < 0 ? undefined : rest[at]);
    if (at >= 0) rest[at] = withFloorEnv(rest[at]);
    return original.call(this, command, ...rest);
  };
  const custom = original[promisify.custom];
  if (custom) {
    wrapped[promisify.custom] = (command, ...rest) => {
      const at = rest.findIndex(isOptions);
      check(isLine, command, rest[0], at < 0 ? undefined : rest[at]);
      if (at >= 0) rest[at] = withFloorEnv(rest[at]);
      return custom(command, ...rest);
    };
  }
  return wrapped;
}

function isThisMachine(host) {
  if (!host) return true;
  const h = String(host).toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h === '0.0.0.0' || h === '::' || h === '::1') return true;
  if (/^(::ffff:)?127\./.test(h) || h === os.hostname().toLowerCase()) return true;
  return Object.values(os.networkInterfaces()).some((list) => (list ?? []).some((i) => i.address.toLowerCase() === h));
}

/** `{ host, port }` of a `Socket#connect` call, or null for a local pipe. */
function targetOf(args) {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  if (first !== null && typeof first === 'object') return first.path ? null : { host: first.host, port: Number(first.port) };
  if (typeof first === 'string' && !/^\d+$/.test(first)) return null;
  return { host: typeof args[1] === 'string' ? args[1] : undefined, port: Number(first) };
}

function namesPort(port) {
  return [process.env.POF_APP_ORIGIN, process.env.POOF_APP_ORIGIN].some((o) => o && o.replace(/\/+$/, '').endsWith(`:${port}`));
}

function checkTarget({ host, port }) {
  if (!isThisMachine(host)) {
    throw new Error(`A test may not call ${host}:${port}: only this machine. Replace the request first, e.g. vi.stubGlobal('fetch', ...) or the client that sends it.`);
  }
  if (LIVE_PORTS.has(port) && !namesPort(port)) {
    throw new Error(`A test may not call port ${port} on this machine, where the running Poof answers. Replace the request, or set POF_APP_ORIGIN to your own test server.`);
  }
}

function install() {
  process.env.NODE_OPTIONS = nodeOptions(process.env.NODE_OPTIONS);
  if (globalThis[INSTALLED]) return;
  globalThis[INSTALLED] = true;
  for (const name of ['spawn', 'spawnSync', 'execFile', 'execFileSync']) childProcess[name] = guard(childProcess[name], false);
  childProcess.fork = guardFork(childProcess.fork);
  for (const name of ['exec', 'execSync']) childProcess[name] = guard(childProcess[name], true);
  syncBuiltinESMExports();
  const connect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function (...args) {
    const target = targetOf(args);
    if (target) checkTarget(target);
    return connect.apply(this, args);
  };
}

install();

module.exports = { paidIn, paidInLine, isThisMachine };
