import { createPixiRenderer } from '@pof-std/engine-pixi';
import { applyCommands, createScene, type SceneCommand, type SpriteNode } from '@pof-std/engine-render';
import { Art, color, type Costume } from './art.ts';
import { layout } from './layout.ts';
import type { Scenario } from './theme.ts';

const bands = ['ground', 'grid', 'range', 'route', 'shadows', 'props', 'team', 'meters', 'focus', 'sparks'] as const;
type Band = typeof bands[number];

/** One Poof sprite per illustrated object or effect. Retain the static nodes
 * across frames and send only changed transforms and materials to the adapter. */
export class Stage {
  renderer = createPixiRenderer();
  art = new Art();
  look!: Costume;
  view = layout(innerWidth, innerHeight);
  reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private commands: SceneCommand[] = [];
  private sprites = new Map<string, SpriteNode>();
  private used = new Set<string>();

  async init(rules: Scenario) {
    const canvas = document.querySelector('canvas')!;
    const { width, height, scale } = this.view;
    await Promise.all([
      this.art.prepare(),
      this.renderer.init(canvas, {
        width, height, resolution: this.resolution(scale), assets: this.art,
        reducedMotion: this.reduced,
      }),
    ]);
    this.renderer.submit(applyCommands(createScene({ camera: { x: width / 2, y: height / 2 } }),
      bands.map((id, order) => ({ op: 'add', node: { id, kind: 'layer', parallax: 1, order, sort: id === 'team' ? 'y' : 'depth' } })),
    ).scene);
    await this.theme(rules);
  }

  private resolution(scale: number) {
    return Math.max(0.7, Math.min(1.75, scale * Math.max(devicePixelRatio, 1.5)));
  }

  async theme(rules: Scenario) {
    this.look = this.art.dress(rules);
    await this.renderer.preload([...this.art.pages.keys()]);
    const errors = this.renderer.stats().assetErrors;
    if (errors.length) throw new Error(JSON.stringify(errors));
    this.commands.push({ op: 'background', color: color(rules.palette.background) });
  }

  resize() {
    this.view = layout(innerWidth, innerHeight);
    const { width, height, scale } = this.view;
    this.renderer.resize(width, height, this.resolution(scale));
    this.commands.push({ op: 'camera', patch: { x: width / 2, y: height / 2 } });
  }

  shock(strength: number, tint: number) {
    if (this.reduced) return;
    this.commands.push(
      { op: 'effect', effect: { kind: 'shake', durationMs: 180, intensity: strength } },
      { op: 'effect', effect: { kind: 'flash', durationMs: 140, intensity: strength * 0.023, color: tint } },
    );
  }

  sprite(layer: Band, id: string, asset: string, x: number, y: number, w: number, h = 0,
    tint = 0xffffff, alpha = 1, rotation = 0, additive = false, z = 0) {
    if (alpha <= 0 || !w) return;
    const source = this.art.pages.get(asset)!;
    const scaleX = w / source.width, scaleY = h ? h / source.height : Math.abs(scaleX);
    const blend = additive ? 'add' : 'normal';
    const old = this.sprites.get(id);
    this.used.add(id);
    if (old && old.x === x && old.y === y && old.scaleX === scaleX && old.scaleY === scaleY &&
      old.alpha === alpha && old.rotation === rotation && old.material.albedo === asset &&
      old.material.tint === tint && old.material.blend === blend && old.z === z && old.layer === layer) return;
    const node: SpriteNode = { kind: 'sprite', layer, id, material: { albedo: asset, blend, tint },
      x, y, z, scaleX, scaleY, alpha, rotation };
    this.sprites.set(id, node);
    if (!old) this.commands.push({ op: 'add', node });
    else this.commands.push({ op: 'set', kind: 'sprite', id, patch: {
      x, y, z, scaleX, scaleY, alpha, rotation, layer, material: node.material,
    } });
  }

  show(dt: number) {
    for (const id of this.sprites.keys()) if (!this.used.has(id)) {
      this.commands.push({ op: 'remove', id });
      this.sprites.delete(id);
    }
    if (dt) this.commands.push({ op: 'advance', dtMs: dt });
    this.renderer.submit(this.commands);
    this.commands.length = 0;
    this.used.clear();
  }
}
