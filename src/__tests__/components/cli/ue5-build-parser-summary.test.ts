/** UnrealBuildTool ends with "Result: Failed (reason)" and "Total execution time: N seconds", not "Build FAILED". */
import { describe, it, expect } from 'vitest';
import { parseBuildOutput } from '@/components/cli/UE5BuildParser';

const log = (result: string) => [
  '[1/3] Compile [x64] Hero.cpp',
  'C:\\Proj\\Source\\MyGame\\Hero.cpp(20): error C2065: x: undeclared identifier',
  result,
  'Total execution time: 75.30 seconds',
].join('\n');

describe('UE5BuildParser: the build summary of UnrealBuildTool', () => {
  it('reads a failed and a good result with the duration', () => {
    expect(parseBuildOutput(log('Result: Failed (OtherCompilationError)')).summary).toMatchObject({ success: false, errorCount: 1, duration: '1m 15s' });
    expect(parseBuildOutput('Result: Succeeded\nTotal execution time: 4.20 seconds').summary).toMatchObject({ success: true, errorCount: 0, duration: '4s' });
  });

  it('does not take the word result inside another line for a summary', () => {
    expect(parseBuildOutput('Compiling Foo.cpp\nTest Result: Failed as expected').summary).toBeNull();
  });
});
