import { createPixiRenderer } from '@pof-std/engine-pixi'
import { applyCommands, createScene, type SceneCommand, type SpriteFields } from '@pof-std/engine-render'
import { clamp, color, height, palette, tuning, width } from './rules.ts'
import { art, makeTextures, pictures } from './textures.ts'
import { view } from './layout.ts'

const bands = ['ground', 'floor', 'cast', 'magic', 'sky'] as const
export type Band = typeof bands[number]
const layerCommands: SceneCommand[] = bands.map((id, order) => ({
  op: 'add', node: { kind: 'layer', id, order, sort: 'depth', parallax: 1 },
}))

/** Reuse slots across frames, including a busy frame of sparks after a kill. */
export class Stage {
  renderer = createPixiRenderer()
  scene = applyCommands(createScene({
    background: color(palette.background), camera: { x: width / 2, y: height / 2 },
  }), layerCommands).scene
  commands: SceneCommand[] = []
  count = 0
  capacity = 0
  visible = 0
  reduced = matchMedia('(prefers-reduced-motion: reduce)').matches

  async init(canvas: HTMLCanvasElement) {
    const ids = makeTextures()
    await this.renderer.init(canvas, {
      width, height, reducedMotion: this.reduced,
      assets: {
        url: art,
        load: async id => pictures[id]!,
      },
    })
    await this.renderer.preload(await ids)
    const errors = this.renderer.stats().assetErrors
    if (errors.length) throw Error(JSON.stringify(errors))
  }

  resize() {
    this.renderer.resize(view.width, view.height)
    this.commands.push({ op: 'camera', patch: { x: view.width / 2, y: view.height / 2 } })
  }

  draw(layer: Band, texture: string, x: number, y: number, w: number, h = 0,
    tint = 0xffffff, alpha = 1, rotation = 0, additive = false, z = -this.count) {
    if (alpha <= 0 || !w) return
    const img = pictures[texture]!
    const id = 's' + this.count++
    const patch: SpriteFields = {
      x, y, z, layer, rotation, visible: true, alpha: clamp(alpha),
      scaleX: w / img.width, scaleY: h ? h / img.height : Math.abs(w) / img.width,
      material: { albedo: texture, blend: additive ? 'add' : 'normal', tint },
    }
    if (this.count > this.capacity) {
      this.commands.push({ op: 'add', node: { kind: 'sprite', id, ...patch } })
      this.capacity++
    } else this.commands.push({ op: 'set', kind: 'sprite', id, patch })
  }

  shake(intensity: number, durationMs = 150) {
    this.commands.push({ op: 'effect', effect: { kind: 'shake', intensity: intensity * tuning.shake, durationMs } })
  }

  flash(color: number, intensity: number, durationMs = 160) {
    this.commands.push({ op: 'effect', effect: { kind: 'flash', color, durationMs,
      intensity: this.reduced ? intensity * 0.3 : intensity } })
  }

  paint(elapsed: number) {
    for (let i = this.count; i < this.visible; i++) {
      this.commands.push({ op: 'set', kind: 'sprite', id: 's' + i, patch: { visible: false } })
    }
    this.commands.push({ op: 'advance', dtMs: elapsed * 1000 })
    this.scene = applyCommands(this.scene, this.commands).scene
    this.renderer.submit(this.scene)
    this.visible = this.count
    this.count = this.commands.length = 0
  }
}
