import { createPixiRenderer } from '@pof-std/engine-pixi'
import { applyCommands, createScene, type Renderer, type SceneCommand, type SpriteFields } from '@pof-std/engine-render'
import type { Art } from './assets.ts'
import type { Arena } from './arena.ts'

const layers = ['yard', 'dust', 'danger', 'bodies', 'shots', 'effects'] as const
type Layer = typeof layers[number]
export const reduced = matchMedia('(prefers-reduced-motion: reduce)')

// Each layer reuses its sprite slots even when a burst ends. Sort bodies by their feet.
export class Stage {
  renderer: Renderer = createPixiRenderer()
  art: Art
  commands: SceneCommand[] = []
  private slots: Record<string, SpriteFields[]> = {}
  private count: Record<string, number> = {}
  private scene = createScene()
  width = 0
  height = 0

  constructor(art: Art) {
    this.art = art
    for (const [order, id] of layers.entries()) {
      this.commands.push({ op: 'add', node: {
        kind: 'layer', id, parallax: 1, order, sort: id === 'bodies' ? 'depth' : 'none'
      } })
      this.count[id] = 0
      this.slots[id] = []
    }
  }

  async start(canvas: HTMLCanvasElement, g: Arena) {
    this.width = g.width
    this.height = g.height
    await this.renderer.init(canvas, {
      width: g.width, height: g.height, assets: this.art.source,
      resolution: Math.min(1.5, Math.max(1, innerWidth * devicePixelRatio / g.width)),
      reducedMotion: reduced.matches
    })
    await this.renderer.preload(Object.keys(this.art.pages))
    const [error] = this.renderer.stats().assetErrors
    if (error) throw Error(error.id + ' ' + error.reason)
    this.center(g)
    reduced.addEventListener('change', () => this.renderer.setReducedMotion(reduced.matches))
  }

  center(g: Arena) {
    if (this.width !== g.width || this.height !== g.height) {
      this.width = g.width
      this.height = g.height
      this.renderer.resize(g.width, g.height)
    }
    this.commands.push({ op: 'camera', patch: { x: g.width / 2, y: g.height / 2 } })
  }

  sprite(layer: Layer, asset: string, x: number, y: number, w: number, h = 0,
    rotation = 0, alpha = 1, tint = 0xffffff, depth = y, additive = false) {
    const index = this.count[layer]++
    const id = layer + index
    const list = this.slots[layer]
    const tex = this.art.pages[asset]
    const isNew = list.length === index
    const s = list[index] ??= { layer, x, y, z: 0, material: { blend: 'normal', albedo: asset } }
    const blend = additive ? 'add' : 'normal'
    if (s.material.albedo !== asset || (s.material.tint ?? 0xffffff) !== tint || s.material.blend !== blend)
      s.material = { albedo: asset, blend, tint }
    s.x = x
    s.y = y
    s.z = -depth
    s.rotation = rotation
    s.scaleX = w / tex.width
    s.scaleY = h === 0 ? Math.abs(s.scaleX) : h / tex.height
    s.alpha = Math.max(0, Math.min(1, alpha))
    s.visible = true
    if (isNew) this.commands.push({ op: 'add', node: { kind: 'sprite', id, ...s } })
    else this.commands.push({ op: 'set', kind: 'sprite', id, patch: s })
  }

  finish(ms: number) {
    for (const layer of layers) {
      const slots = this.slots[layer]
      for (let i = this.count[layer]; i < slots.length && slots[i].visible; i++) {
        slots[i].visible = false
        this.commands.push({ op: 'set', kind: 'sprite', id: layer + i, patch: { visible: false } })
      }
      this.count[layer] = 0
    }
    this.commands.push({ op: 'advance', dtMs: ms })
    const next = applyCommands(this.scene, this.commands)
    if (next.issues.length) throw Error(next.issues[0].reason)
    this.scene = next.scene
    this.commands.length = 0
    this.renderer.submit(this.scene)
  }
}
