/** The seat adapters' argument vectors: model + effort flags, confinement flags, and no prompt text on argv. */
import { describe, expect, it } from 'vitest';
import { claudeSpikeArgs, claudeTextArgs } from '@/lib/council/seats/claude';
import { codexTextArgs, codexWorkArgs } from '@/lib/council/seats/codex';
import { attemptJob } from '@/lib/council/prompts';
import type { Seat } from '@/lib/council/types';

const FABLE: Seat = { id: 's1', cli: 'claude', model: 'claude-fable-5-2', effort: 'high', label: 'Fable 5.2 high' };
const ASTRA: Seat = { id: 's2', cli: 'codex', model: 'gpt-6.3-astra', effort: 'xhigh', label: 'GPT 6.3 Astra xhigh' };

function after(args: string[], flag: string): string | undefined {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
}

describe('claude seat args', () => {
  it('text: no tools, one turn, the model and effort', () => {
    const a = claudeTextArgs(FABLE, '/tmp/sys.txt', []);
    expect(after(a, '--tools')).toBe('');
    expect(after(a, '--max-turns')).toBe('1');
    expect(after(a, '--model')).toBe('claude-fable-5-2');
    expect(after(a, '--effort')).toBe('high');
    expect(a).toContain('--restricted');
    expect(a).not.toContain('--add-dir');
  });

  it('text with images: the Read tool alone, on the images folders', () => {
    const a = claudeTextArgs(FABLE, '/tmp/sys.txt', ['/area/run/s2']);
    expect(after(a, '--tools')).toBe('Read');
    expect(after(a, '--allowedTools')).toBe('Read');
    expect(after(a, '--add-dir')).toBe('/area/run/s2');
  });

  it('spike: file tools only, edits auto-accepted, confined to the seat folder', () => {
    const a = claudeSpikeArgs(FABLE, '/area/run/s1');
    expect(after(a, '--tools')).toBe('Read,Write,Edit,Glob');
    expect(after(a, '--allowedTools')).toBe('Read,Write,Edit,Glob');
    expect(after(a, '--permission-mode')).toBe('acceptEdits');
    expect(after(a, '--add-dir')).toBe('/area/run/s1');
    expect(a).toContain('--restricted');
    // stream-json so the seat transcript shows every step; it needs --verbose with -p.
    expect(after(a, '--output-format')).toBe('stream-json');
    expect(a).toContain('--verbose');
  });
});

describe('codex seat args', () => {
  it('text: read-only bridge stance plus model, effort, images, then -- -', () => {
    const a = codexTextArgs(ASTRA, '/tmp/w', '/tmp/last.txt', ['/area/a.png']);
    expect(after(a, '-s')).toBe('read-only');
    expect(after(a, '-m')).toBe('gpt-6.3-astra');
    expect(after(a, '-c')).toBe('model_reasoning_effort=xhigh');
    expect(after(a, '-i')).toBe('/area/a.png');
    expect(a.slice(-2)).toEqual(['--', '-']);
    expect(a.filter((x) => x === '-').length).toBe(1);
  });

  it('image/spike: workspace-write confined to the seat folder', () => {
    const a = codexWorkArgs(ASTRA, '/area/run/s2', '/tmp/last.txt', []);
    expect(after(a, '-s')).toBe('workspace-write');
    expect(after(a, '-C')).toBe('/area/run/s2');
    expect(a.slice(-2)).toEqual(['--', '-']);
  });
});

describe('attempt prompts', () => {
  it('an image brief asks for image_gen and image.png; a spike brief for a no-network index.html', () => {
    expect(attemptJob({ prompt: 'A cozy diner at night.', kind: 'image' }).prompt).toMatch(/image_gen[\s\S]*image\.png/);
    expect(attemptJob({ prompt: 'A dash meter.', kind: 'spike' }).prompt).toMatch(/index\.html[\s\S]*No network/);
    const t = attemptJob({ prompt: 'Name it.', kind: 'text', schema: { type: 'object' } });
    expect(t.json).toBe(true);
    expect(t.prompt).toContain('JSON only');
  });
});
