import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { buildCliArgs, quoteArgsForCmd } from '@/lib/claude-terminal/cli-service';

const BASE = ['-p', '-', '--output-format', 'stream-json', '--verbose', '--dangerously-skip-permissions'];
const ENV_KEY = 'POF_CLI_MCP_CONFIG';

describe('buildCliArgs', () => {
  let original: string | undefined;
  const tempFiles: string[] = [];

  beforeEach(() => {
    original = process.env[ENV_KEY];
    delete process.env[ENV_KEY];
  });

  afterEach(() => {
    if (original === undefined) delete process.env[ENV_KEY];
    else process.env[ENV_KEY] = original;
    for (const f of tempFiles.splice(0)) {
      try { fs.unlinkSync(f); } catch { /* ignore */ }
    }
  });

  it('returns exactly the base args with no opts (off-state unchanged)', () => {
    expect(buildCliArgs()).toEqual(BASE);
  });

  it('appends --resume when a resumeSessionId is given', () => {
    expect(buildCliArgs({ resumeSessionId: 'abc123' })).toEqual([...BASE, '--resume', 'abc123']);
  });

  it('does NOT add MCP args when enableMcp is false, even if the env var is set', () => {
    const file = path.join(os.tmpdir(), `pof-cli-${process.pid}-${Date.now()}.json`);
    fs.writeFileSync(file, '{"mcpServers":{}}');
    tempFiles.push(file);
    process.env[ENV_KEY] = file;
    expect(buildCliArgs({ enableMcp: false })).toEqual(BASE);
  });

  it('appends MCP args when enableMcp is true and the env var points at a file', () => {
    const file = path.join(os.tmpdir(), `pof-cli-${process.pid}-${Date.now()}-on.json`);
    fs.writeFileSync(file, '{"mcpServers":{}}');
    tempFiles.push(file);
    process.env[ENV_KEY] = file;
    expect(buildCliArgs({ enableMcp: true })).toEqual([...BASE, '--mcp-config', file, '--strict-mcp-config']);
  });

  it('omits MCP args when enableMcp is true but the env var is unset (default off)', () => {
    expect(buildCliArgs({ enableMcp: true })).toEqual(BASE);
  });

  it('an explicit mcpConfigPath appends --mcp-config <p> --strict-mcp-config', () => {
    expect(buildCliArgs({ mcpConfigPath: 'C:/x/mcp.json' })).toEqual([...BASE, '--mcp-config', 'C:/x/mcp.json', '--strict-mcp-config']);
  });

  it('mcpConfigPath wins over enableMcp (the env-gated config is not added too)', () => {
    const file = path.join(os.tmpdir(), `pof-cli-${process.pid}-${Date.now()}-win.json`);
    fs.writeFileSync(file, '{"mcpServers":{}}');
    tempFiles.push(file);
    process.env[ENV_KEY] = file;
    const args = buildCliArgs({ enableMcp: true, mcpConfigPath: 'own.json', resumeSessionId: 's1' });
    expect(args).toEqual([...BASE, '--resume', 's1', '--mcp-config', 'own.json', '--strict-mcp-config']);
    expect(args.filter((a) => a === '--mcp-config')).toHaveLength(1);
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
