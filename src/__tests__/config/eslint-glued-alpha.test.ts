/** The repo's own config refuses hex digits glued onto a colour, and leaves other text alone. */
import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { ESLint } from 'eslint';

const eslint = new ESLint({ cwd: process.cwd() });

async function glued(code: string, file = 'src/components/ui/zz-glued.tsx'): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: path.join(process.cwd(), file) });
  return result.messages.filter((m) => m.ruleId === 'poof/no-glued-alpha').map((m) => `${m.severity} ${m.message}`);
}

describe('hex digits glued onto a colour', () => {
  it.each([
    ['a plain name', 'export const a = (color: string) => `${color}33`;'],
    ['inside a longer value', 'export const a = (ACCENT_CYAN: string) => `1px solid ${ACCENT_CYAN}1a`;'],
    ['a member', 'export const a = (t: { accent: string }) => `0 0 6px ${t.accent}99, none`;'],
    ['a lookup', 'export const a = (COLORS: Record<string, string>, id: string) => `${COLORS[id]}1f`;'],
    ['a call', 'export const a = (qualityColor: (n: number) => string) => `${qualityColor(3)}22`;'],
    ['a fallback', 'export const a = (x: { v?: string }, tint: string) => `${x.v ?? tint}22`;'],
  ])('refuses %s, as an error', async (_name, code) => {
    const found = await glued(code);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/^2 .*withOpacity/);
  }, 60_000);

  it('refuses it in the Floor Plan too', async () => {
    expect(await glued('export const a = (color: string) => `${color}33`;', 'src/components/floor/zz-glued.tsx')).toHaveLength(1);
  }, 60_000);

  it.each([
    ['a word', 'export const a = (verb: string) => `${verb}ed`;'],
    ['a colour followed by text', 'export const a = (color: string) => `${color} 33%, ${color}-ed ${color}face`;'],
    ['an exact constant', "export const a = 'x' + `y`;"],
  ])('leaves %s alone', async (_name, code) => {
    expect(await glued(code)).toEqual([]);
  }, 60_000);
});
