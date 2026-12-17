// Ink to Life: the scene table, the pose mapping that keeps the prototype's fourteen poses under sixteen scenes,
// the runtime copy per scene, and the copy rule that the decision technique is never named.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { detailRows, NODES, SUMMARIES } from '@m/ink/runtime/copy';
import { ANCHORS, CHAPTERS, LAST_SCENE, poseOf, SCENE_COUNT, sideOf, TAB_GROUPS } from '@m/ink/scenes';

describe('scene table', () => {
  it('has the Crate six chapters, in order, starting at increasing scenes', () => {
    expect(CHAPTERS.map((c) => c.name)).toEqual(['Start', 'Understanding the game', 'Development process', 'Tests', 'Shipping', 'Pricing']);
    const starts = CHAPTERS.map((c) => c.start);
    expect(starts[0]).toBe(0);
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
    expect(starts.at(-1)).toBe(LAST_SCENE);
  });
  it('tabs point inside their own chapter, and chapter 3 carries the quest and the decision', () => {
    for (const g of TAB_GROUPS) {
      const lo = CHAPTERS[g.chapter]!.start;
      const hi = CHAPTERS[g.chapter + 1]?.start ?? SCENE_COUNT;
      for (const t of g.items) expect(t.goto >= lo && t.goto < hi, `${t.label} -> ${t.goto}`).toBe(true);
    }
    expect(TAB_GROUPS.find((g) => g.chapter === 2)!.items.map((t) => t.label)).toEqual(['Boss', 'Equipment', 'Quest', 'Choice']);
  });
  it('anchors land on real scenes', () => {
    for (const at of Object.values(ANCHORS)) expect(at >= 0 && at <= LAST_SCENE).toBe(true);
  });
});

describe('pose mapping', () => {
  it('keeps the prototype poses: 0-8 as is, 9-10 hold pose 8, 11-15 are the old 9-13', () => {
    expect([0, 1, 7, 8, 9, 10, 11, 15].map(poseOf)).toEqual([0, 1, 7, 8, 8, 8, 9, 13]);
    expect(poseOf(10.5)).toBeCloseTo(8.5);
  });
  it('is continuous and never goes back', () => {
    let last = poseOf(0);
    for (let s = 0.01; s <= LAST_SCENE; s += 0.01) {
      const p = poseOf(s);
      expect(p).toBeGreaterThanOrEqual(last);
      expect(p - last).toBeLessThan(0.02);
      last = p;
    }
  });
  it('fades the shield only around the two added scenes', () => {
    expect(sideOf(8)).toBe(0);
    expect(sideOf(9)).toBe(1);
    expect(sideOf(10)).toBe(1);
    expect(sideOf(11)).toBe(0);
  });
});

describe('runtime copy', () => {
  it('has a description and a close reading for every scene, and six notes per blueprint', () => {
    expect(SUMMARIES).toHaveLength(SCENE_COUNT);
    const c = { beast: 'phoenix', relic: 'key', tool: 'wings', mode: 'hub' };
    const titles = Array.from({ length: SCENE_COUNT }, (_, i) => detailRows(i, c, ['Decision story', 'Web action'])[0]);
    expect(new Set(titles).size).toBe(SCENE_COUNT);
    expect(NODES).toHaveLength(4);
    for (const n of NODES) expect(n).toHaveLength(6);
  });
});

describe('copy rule', () => {
  // The owner's rule for "What Poof does": never name how decisions are made (FULL-SCOPE.md, design brief).
  const BANNED = [/one question at a time/i, /click\w* and the agent appl/i, /drafts? become ink/i, /pencil (?:turns|becomes) ink/i];
  it('Ink to Life names no decision technique', () => {
    const dir = fileURLToPath(new URL('../src/ink', import.meta.url));
    const files = fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && /\.(?:ts|tsx)$/.test(e.name));
    expect(files.length).toBeGreaterThan(5);
    const hits = files.flatMap((e) => {
      const text = fs.readFileSync(path.join(e.parentPath, e.name), 'utf8');
      return BANNED.filter((re) => re.test(text)).map((re) => `${e.name}: ${re}`);
    });
    expect(hits).toEqual([]);
  });
});
