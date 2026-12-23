/** Unreal Header Tool prints "File.h(12): Error: message" (capital, no code). A reflection mistake is one of the
 *  most common build failures, and it was read as zero errors. */
import { describe, it, expect } from 'vitest';
import { parseBuildOutput } from '@/components/cli/UE5BuildParser';

const UHT = [
  'Parsing headers for MyGameEditor',
  "C:\\Proj\\Source\\MyGame\\Hero.h(14): Error: Unable to find 'class', 'delegate', 'enum', or 'struct' with name 'FMissing'",
  "C:\\Proj\\Source\\MyGame\\Hero.h(20): Warning: Property 'Speed' has no category",
].join('\n');

describe('UE5BuildParser: header tool diagnostics', () => {
  it('reads the error and the warning with their file and line', () => {
    const { diagnostics } = parseBuildOutput(UHT);
    expect(diagnostics.map((d) => [d.severity, d.file, d.line, d.code])).toEqual([
      ['error', 'Source\\MyGame\\Hero.h', 14, null],
      ['warning', 'Source\\MyGame\\Hero.h', 20, null],
    ]);
    expect(diagnostics[0].message).toContain("with name 'FMissing'");
  });

  it('reads an error in a Build.cs file', () => {
    const { diagnostics } = parseBuildOutput('C:\\Proj\\Source\\MyGame\\MyGame.Build.cs(9,42): error CS1002: ; expected');
    expect(diagnostics.map((d) => [d.severity, d.file, d.line, d.column, d.code, d.message])).toEqual([
      ['error', 'Source\\MyGame\\MyGame.Build.cs', 9, 42, 'CS1002', '; expected'],
    ]);
  });

  it('reads a compiler line that carries no code', () => {
    const { diagnostics } = parseBuildOutput('Compiling Foo.cpp\nFoo.cpp(3): error: expected a declaration');
    expect(diagnostics.map((d) => [d.severity, d.line, d.message])).toEqual([['error', 3, 'expected a declaration']]);
  });
});
