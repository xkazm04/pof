// The procedural ink of the plate (the prototype's rays()): the sun's fan of tapered G-pen lines, the drafting
// grid, the ink drops at the nib and the glints. Seeded, so every visit draws the same lines. The strings are
// SVG markup built from numbers only (no user text).
import { cos, pi, seeded, sin } from './math';

// The prototype's inks, as the shared tokens (#10100f is --ink; #19180e has no token: --dots-ink #181713 is the
// nearest, see PROVENANCE.md).
const PAPER_RAY = 'var(--c-fffdd9)';
const DARK_RAY = 'var(--c-12120b)';
const INK = 'var(--ink)';
const DRAFT_INK = 'var(--dots-ink)';

export interface ProceduralParts {
  streaks: Element;
  shine: Element;
  draft: Element;
  drops: Element;
  glints: Element;
}

export function drawProcedural(el: ProceduralParts): void {
  const { random, between } = seeded(719);
  let light = '';
  let ink = '';
  const point = (a: number, r: number) => Math.round(548 + r * cos(a)) + ' ' + Math.round(385 + r * sin(a));
  const ray = (a: number, inner: number, outer: number, spread: number, fill: string) =>
    '<path d="M' + point(a, inner) + 'L' + point(a - spread, outer) + ' ' + point(a + spread, outer) + 'Z" fill="' + fill + '"/>';
  // A fan of tapered G-pen lines. Leave the left of the sheet clear for type.
  for (let i = 0; i < 96; i++) {
    const a = (i * 2 * pi) / 96 + between(-0.022, 0.022);
    light += ray(a, between(125, 365), 392, between(0.001, 0.024), i % 4 ? PAPER_RAY : DARK_RAY);
  }
  for (let i = 0; i < 54; i++) {
    const a = between(-1.48, 1.56);
    const r = between(220, 480);
    const w = random() ** 3;
    ink += ray(a, r, 1150, 0.0013 + 0.019 * w, INK);
    if (w > 0.13) for (let j = 1; j < 5; j++) ink += ray(a + 0.021 * w + 0.007 * j, r + between(-26, 140), 1150, 0.0015, INK);
  }
  for (let i = 0; i < 30; i++) {
    const a = between(1.7, 4.76);
    ink += ray(a, between(270, 362), between(419, 510), between(0.0009, 0.006), INK);
  }
  el.streaks.innerHTML = ink;
  el.shine.innerHTML = light;

  let plan = '';
  for (let x = 0; x <= 900; x += 30) plan += '<path d="M' + (x + 50) + ' 45v710 M42 ' + x + 'h929"/>';
  plan = '<g stroke-width="1" opacity=".22">' + plan + '</g>';
  for (let r = 315; r <= 399; r += 21) plan += '<circle cx="488" cy="413" r="' + r + '" stroke-dasharray="' + (r % 2 ? '7 14' : '2 4') + '"/>';
  for (let a = 0; a < 360; a += 3) plan += '<path transform="rotate(' + a + ' 488 413)" d="M488 16v' + (a % 15 ? 7 : 22) + '"/>';
  for (let i = 0; i < 22; i++) {
    const x = between(110, 900);
    const y = between(72, 677);
    plan += '<path d="M' + x + ' ' + y + 'h23m-11.5 -11.5v23"/>';
  }
  el.draft.innerHTML = '<g stroke="' + DRAFT_INK + '" fill="none" stroke-width="1.8">' + plan + '</g>';

  let drops = '';
  for (let i = 0; i < 64; i++) {
    const x = between(-91, 226);
    const y = between(-172, 74) * (1 - Math.abs(x) / 335);
    const r = 1 + random() ** 3 * 5;
    drops += '<ellipse cx="' + x + '" cy="' + y + '" rx="' + r + '" ry="' + r * between(1, 2.1) + '" transform="rotate(' + (Math.atan2(-x, y) * 180) / pi + ' ' + x + ' ' + y + ')" />';
  }
  el.drops.innerHTML = drops;
  el.glints.innerHTML = (
    [
      [126, 287, 43, 0], [161, 324, 21, 0], [788, 92, 34, 1], [759, 119, 22, 0],
      [926, 500, 40, 1], [895, 535, 23, 1], [380, 694, 34, 1], [150, 404, 21, 0],
      [390, 34, 21, 0], [966, 455, 30, 0],
    ] as const
  )
    .map(
      ([x, y, w, white], i) =>
        '<use href="#spark" x="' + x + '" y="' + y + '" width="' + w + '" height="' + w * 1.2 + '" style="animation-delay:-' + i * 0.38 + 's;color:' + (white ? 'white' : 'var(--ink)') + ';--line:var(--ink)"/>',
    )
    .join('');
}

/** Empties what drawProcedural wrote (teardown, so a remount draws the same thing again). */
export function clearProcedural(el: ProceduralParts): void {
  for (const node of Object.values(el)) node.innerHTML = '';
}
