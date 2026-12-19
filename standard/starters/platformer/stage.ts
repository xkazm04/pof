import { createPixiRenderer } from '@pof-std/engine-pixi'
import { applyCommands, createScene, type SceneCommand, type SpritePatch } from '@pof-std/engine-render'
import { Art, type Picture } from './art.ts'
import { clamp } from './run.ts'
import type { Theme } from './theme.ts'

// The camera lives in world space. Layers with parallax 0 use the screen centre as origin.
const layers = {
  sky: 0, distance: 0.16, hills: 0.37, fog: 0, trees: 1, decor: 1, rock: 1, turf: 1,
  danger: 1, items: 1, wake: 1, festival: 0, hero: 1, sparks: 1, front: 1.18, air: 0,
}
type Layer = keyof typeof layers
type Look = SpritePatch & { tint?: number, add?: boolean, height?: number }

export class Stage {
  renderer = createPixiRenderer()
  art = new Art()
  scene = createScene()
  commands: SceneCommand[] = []
  reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  width = 1280
  height = 720
  left = 0

  private measure() {
    const aspect = innerWidth / Math.max(1, innerHeight)
    this.width = Math.round(clamp(720 * aspect, 840, 1792))
    this.height = Math.round(this.width / aspect)
    return Math.min(1.5, Math.max(1, devicePixelRatio * innerWidth / this.width))
  }

  async init(canvas: HTMLCanvasElement) {
    const resolution = this.measure()
    await Promise.all([
      this.art.prepare(),
      this.renderer.init(canvas, {
        width: this.width, height: this.height, resolution, assets: this.art, reducedMotion: this.reduced,
      }),
    ])
  }

  async prepare(theme: Theme) {
    await this.renderer.preload(this.art.choose(theme))
    const errors = this.renderer.stats().assetErrors
    if (errors.length) throw Error(JSON.stringify(errors))
  }

  resize() {
    const resolution = this.measure()
    this.renderer.resize(this.width, this.height, resolution)
  }

  clear() {
    this.commands.length = 0
    this.scene = createScene()
    Object.entries(layers).forEach(([id, parallax], order) => {
      this.commands.push({ op: 'add', node: { kind: 'layer', id, parallax, order, sort: 'none' } })
    })
  }

  put(id: string, page: Picture, layer: Layer, x: number, y: number, width: number, look: Look = {}) {
    const { tint, add, height, ...patch } = look
    const texture = this.art.pages[page]
    const scaleX = width / texture.width
    const scaleY = height ? height / texture.height : Math.abs(scaleX)
    this.commands.push({
      op: 'add',
      node: {
        kind: 'sprite', id, layer, x, y, z: 0, scaleX, scaleY,
        material: { albedo: this.art.asset(page), tint, blend: add ? 'add' : 'normal' }, ...patch,
      },
    })
  }

  set(id: string, patch: SpritePatch) {
    this.commands.push({ op: 'set', kind: 'sprite', id, patch })
  }

  pulse(amount: number, tint: number, alpha = 0.12) {
    if (this.reduced) return
    this.commands.push(
      { op: 'effect', effect: { kind: 'shake', durationMs: 180, intensity: amount } },
      { op: 'effect', effect: { kind: 'flash', durationMs: 168, color: tint, intensity: alpha } },
    )
  }

  submit(frames: number) {
    this.commands.push(
      { op: 'camera', patch: { x: this.left + this.width / 2, y: 360 } },
      { op: 'advance', dtMs: frames * 1000 / 60 },
    )
    const { scene, issues } = applyCommands(this.scene, this.commands)
    if (issues.length) throw Error(JSON.stringify(issues[0]))
    this.scene = scene
    this.commands.length = 0
    this.renderer.submit(scene)
  }
}
