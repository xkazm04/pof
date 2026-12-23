// Shell-wrapping verification helpers — promote the ad-hoc UE-launch /
// functional-test / Gemini-vision patterns the vertical slice used
// (PS-1/PS-2/PS-3/HUD/Characters) into reusable primitives. Pure logic lives
// in verification-core.ts (unit-tested); these are the thin Node wrappers.
import { spawn, execFileSync, type SpawnOptions } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseAutomationLog,
  pickNewestScreenshot,
  resolveGeminiPrompt,
  buildGeminiArgs,
  type FunctionalResult,
} from './verification-core';
import { resolveUEBinary } from './ci-harness';

// All paths are env-overridable so the harness runs on CI / other machines.
// The editor binaries come from the one shared resolver (ci-harness.ts → the app's
// resolveEditorBinary, UE_5.8 install default), so no engine literal lives here.
const UE_CMD = resolveUEBinary(false);
const UE_EDITOR = resolveUEBinary(true);
const UPROJECT = process.env.POF_UPROJECT ?? 'C:\\Users\\kazda\\Documents\\Unreal Projects\\PoF\\PoF.uproject';
const UE_PROJECT_DIR = process.env.POF_UE_PROJECT_DIR ?? 'C:\\Users\\kazda\\Documents\\Unreal Projects\\PoF';
const SCREENSHOT_DIR = `${UE_PROJECT_DIR}\\Saved\\Screenshots\\WindowsEditor`;
const PERSONAS_DIR = process.env.POF_PERSONAS_DIR ?? 'C:\\Users\\kazda\\kiro\\personas';
const GEMINI_SCRIPT = `${PERSONAS_DIR}\\.claude\\skills\\leonardo\\tools\\gemini-recognize.mjs`;

/** Absolute path of this helpers dir's sibling fixtures/gemini-prompts dir. */
const GEMINI_PROMPTS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'gemini-prompts');

function run(cmd: string, args: string[], opts: SpawnOptions = {}): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { ...opts });
    let out = '';
    child.stdout?.on('data', (d) => { out += d.toString('utf-8'); });
    child.stderr?.on('data', (d) => { out += d.toString('utf-8'); });
    child.on('close', (code) => resolve({ code: code ?? -1, out }));
    child.on('error', (e) => resolve({ code: -1, out: out + `\n[spawn error] ${e.message}` }));
  });
}

export interface RunFunctionalTestOptions {
  /** Map to load before running automation (default the vertical slice). */
  map?: string;
  timeoutMs?: number;
}

/**
 * Run a UE automation/functional test headless and parse the result.
 * `testPath` is the automation filter, e.g.
 * `Project.Functional Tests.Maps.VerticalSlice.VSFunctionalTest`.
 *
 * Note: headless UE often exits non-zero on shutdown (a benign teardown
 * crash) AFTER the work — success is judged from the log, not the exit code.
 */
export async function runFunctionalTest(
  testPath: string,
  opts: RunFunctionalTestOptions = {},
): Promise<FunctionalResult> {
  const map = opts.map ?? '/Game/Maps/VerticalSlice';
  const { out } = await run(UE_CMD, [
    UPROJECT, map,
    `-ExecCmds=Automation RunTests ${testPath};Quit`,
    '-unattended', '-nopause', '-nullrhi', '-log',
  ], { timeout: opts.timeoutMs ?? 1_800_000 });
  return parseAutomationLog(out);
}

export interface LaunchScreenshotOptions {
  map?: string;
  resX?: number;
  resY?: number;
  /** Seconds to let the game run before grabbing the newest screenshot. */
  settleSec?: number;
}

/**
 * Launch the slice in a real (rendered) window, take a HighResShot, terminate,
 * and return the newest screenshot path (or null). Used for every Gemini
 * visual gate — the functional test runs `-nullrhi` and cannot render the HUD
 * or character meshes, so visual checks need a real launch.
 */
export async function launchAndScreenshot(opts: LaunchScreenshotOptions = {}): Promise<string | null> {
  const map = opts.map ?? '/Game/Maps/VerticalSlice';
  const resX = opts.resX ?? 1280;
  const resY = opts.resY ?? 720;
  const settleSec = opts.settleSec ?? 25;
  const startedAt = Date.now();
  const child = spawn(UE_EDITOR, [
    UPROJECT, map, '-game', '-windowed', `-ResX=${resX}`, `-ResY=${resY}`,
    `-ExecCmds=HighResShot ${resX}x${resY}`,
  ], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, settleSec * 1000));
  // By PID and its tree only: ending editors by image name would close the one the operator is working in, unsaved.
  try {
    if (child.pid) execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } catch { /* already gone */ }
  await new Promise((r) => setTimeout(r, 1500));
  // Only a picture this launch took: an editor that failed to start must not pass on yesterday's screenshot.
  return pickNewestScreenshot(SCREENSHOT_DIR, startedAt);
}

/**
 * Describe a screenshot with Gemini vision. `promptOrFixture` is either a
 * literal prompt or a fixture name resolved from e2e/fixtures/gemini-prompts/.
 * Returns Gemini's text. The personas .env (with GEMINI_API_KEY) is loaded by
 * gemini-recognize.mjs's own dotenv; we pass the key through if present.
 */
export async function geminiCheck(screenshotPath: string, promptOrFixture: string): Promise<string> {
  const prompt = resolveGeminiPrompt(promptOrFixture, GEMINI_PROMPTS_DIR);
  const args = buildGeminiArgs(GEMINI_SCRIPT, screenshotPath, prompt);
  const { out } = await run('node', args, { cwd: PERSONAS_DIR, timeout: 120_000 });
  return out.trim();
}

export interface CookedSmokeResult {
  /** PASS verdict — derived from the process exit code (0 = PASS). */
  passed: boolean;
  exitCode: number;
  out: string;
}

/**
 * Run the cooked-build self-check: launch the packaged exe with
 * `-ExecCmds="ARPG.Verify.SliceCI"`, which runs the slice gameplay self-check
 * and exits with the verdict as the process exit code (0 = PASS, 1 = FAIL).
 *
 * Exit code is the reliable signal because the Shipping target compiles out
 * logging (bUseLoggingInShipping=false) — a PASS *log* line never appears, so
 * the SP-E smoke-test (which greps the log) can't see the verdict. This bridges
 * SP-E (process-level "it boots") to the functional test (PIE "gameplay works")
 * for the packaged path.
 */
export async function runCookedVerifySlice(opts: {
  exePath: string;
  resX?: number;
  resY?: number;
  timeoutMs?: number;
}): Promise<CookedSmokeResult> {
  const resX = opts.resX ?? 1280;
  const resY = opts.resY ?? 720;
  const { code, out } = await run(opts.exePath, [
    '-windowed', `-ResX=${resX}`, `-ResY=${resY}`,
    '-ExecCmds=ARPG.Verify.SliceCI',
    '-unattended', '-nopause',
  ], { timeout: opts.timeoutMs ?? 120_000 });
  return { passed: code === 0, exitCode: code, out };
}
