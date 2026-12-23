import { describe, expect, it } from 'vitest';
import { parseCrashLog } from '@/lib/crash-analyzer/crash-log-parser';

const at = (s: string) => `[2026.12.20-10.11.12:345][ 77]${s}`;
/** The shape Unreal 5.8 writes to Saved/Logs (FWindowsErrorOutputDevice): the marker is on every frame line. */
const LOG = [
  '[2026.12.20-10.00.00:001][  0]LogInit: Engine Version: 5.8.0-48000000+++UE5+Release-5.8',
  '[2026.12.20-10.02.00:001][ 12]LogAudio: Error: Failed to load sound wave',
  at('LogWindows: Error: === Critical error: ==='),
  at('LogWindows: Error: '),
  at('LogWindows: Error: Fatal error!'),
  at('LogWindows: Error: '),
  at('LogWindows: Error: Unhandled Exception: EXCEPTION_ACCESS_VIOLATION reading address 0x0000000000000008'),
  at('LogWindows: Error: '),
  at('LogWindows: Error: [Callstack] 0x00007ff9a1b2c3d4 UnrealEditor-Engine.dll!UWorld::Tick() [D:\\build\\++UE5\\Sync\\Engine\\Source\\Runtime\\Engine\\Private\\LevelTick.cpp:1500]'),
  at('LogWindows: Error: [Callstack] 0x00007ff9a1b2c3d5 UnrealEditor-Hollow.dll!TMap<int,AHero *>::Find() [C:\\My Games\\Hollow\\Source\\Hollow\\Hero.cpp:42]'),
  at('LogWindows: Error: [Callstack] 0x00007ff9a1b2c3d6 kernel32.dll!UnknownFunction []'),
].join('\r\n');

describe('parseCrashLog on a log Unreal wrote', () => {
  const r = parseCrashLog(LOG)!;

  it('reports the crash, not the first error of the session', () => {
    expect(r.errorMessage).toMatch(/^Unhandled Exception: EXCEPTION_ACCESS_VIOLATION/);
    expect(r.crashType).toBe('nullptr_deref');
    expect(r.timestamp).toBe('2026-12-20T10:11:12Z');
  });

  it('reads frames that carry the marker on their own line, and paths with spaces', () => {
    expect(r.callstack.map((f) => [f.moduleName, f.functionName, f.sourceFile, f.lineNumber])).toEqual([
      ['UnrealEditor-Engine.dll', 'UWorld::Tick', 'D:\\build\\++UE5\\Sync\\Engine\\Source\\Runtime\\Engine\\Private\\LevelTick.cpp', 1500],
      ['UnrealEditor-Hollow.dll', 'TMap<int,AHero *>::Find', 'C:\\My Games\\Hollow\\Source\\Hollow\\Hero.cpp', 42],
      ['kernel32.dll', 'UnknownFunction', null, null],
    ]);
  });

  it('takes the project module for game code, and neither the engine nor Windows', () => {
    expect(r.callstack.map((f) => f.isGameCode)).toEqual([false, true, false]);
  });

  it('reads the engine version from the header and does not guess one', () => {
    expect(r.machineState.engineVersion).toBe('5.8.0');
    expect(parseCrashLog(at('LogWindows: Error: Assertion failed: x'))!.machineState.engineVersion).toBe('Unknown');
  });
});
