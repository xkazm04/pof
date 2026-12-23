import { describe, it, expect } from 'vitest';
import { buildCliArgs, quoteArgsForCmd } from '@/lib/claude-terminal/cli-service';

const BASE = ['-p', '-', '--output-format', 'stream-json', '--verbose', '--dangerously-skip-permissions'];

describe('buildCliArgs', () => {
  it('returns exactly the base args with no opts (off-state unchanged)', () => {
    expect(buildCliArgs()).toEqual(BASE);
  });

  it('appends --resume when a resumeSessionId is given', () => {
    expect(buildCliArgs({ resumeSessionId: 'abc123' })).toEqual([...BASE, '--resume', 'abc123']);
  });

  it('an explicit mcpConfigPath appends --mcp-config <p> --strict-mcp-config', () => {
    expect(buildCliArgs({ mcpConfigPath: 'C:/x/mcp.json' })).toEqual([...BASE, '--mcp-config', 'C:/x/mcp.json', '--strict-mcp-config']);
  });

  it('a resumed run keeps its session and its tools', () => {
    expect(buildCliArgs({ mcpConfigPath: 'own.json', resumeSessionId: 's1' })).toEqual([...BASE, '--resume', 's1', '--mcp-config', 'own.json', '--strict-mcp-config']);
  });

  it('undefined new options keep the default byte-identical', () => {
    expect(buildCliArgs({ mcpConfigPath: undefined })).toEqual(BASE);
    expect(buildCliArgs({ mcpConfigPath: '' })).toEqual(BASE);
  });
});

describe('quoteArgsForCmd (win32 shell:true)', () => {
  it('leaves the default args and a uuid session id untouched', () => {
    const args = [...BASE, '--resume', '3f2a9c1e-7b5d-4e8a-9c2f-1a2b3c4d5e6f', '--model', 'opus'];
    expect(quoteArgsForCmd(args)).toEqual({ ok: true, args });
  });

  it('double-quotes a path with a space or cmd separators', () => {
    const r = quoteArgsForCmd(['--mcp-config', 'C:\\Users\\Jane Doe\\.pof\\studio\\mcp.json', 'a;b', 'x(1)']);
    expect(r).toEqual({ ok: true, args: ['--mcp-config', '"C:\\Users\\Jane Doe\\.pof\\studio\\mcp.json"', '"a;b"', '"x(1)"'] });
  });

  it('doubles trailing backslashes inside quotes so the closing quote is not escaped', () => {
    expect(quoteArgsForCmd(['C:\\a b\\'])).toEqual({ ok: true, args: ['"C:\\a b\\\\"'] });
  });

  it('refuses metacharacters cmd.exe acts on even inside quotes', () => {
    for (const bad of ['id&calc', 'a|b', 'x>y', 'p%PATH%', 'q"r', 'bang!', 'caret^', 'line\nbreak']) {
      const r = quoteArgsForCmd(['--resume', bad]);
      expect(r.ok).toBe(false);
    }
  });
});
