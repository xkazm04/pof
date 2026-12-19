import { createPixiRenderer } from '@pof-std/engine-pixi'
import { applyCommands, createScene, type AssetSource, type FrameRect, type SceneCommand, type SpritePatch } from '@pof-std/engine-render'
import { HEIGHT, WIDTH } from './duel.ts'
import type { Pages } from './textures.ts'

interface Style {
  tint?: number
  opacity?: number
  angle?: number
  add?: boolean
  frame?: FrameRect
  ax?: number
  ay?: number
}

const layers = ['sky', 'deck', 'mechs', 'action'] as const

/** Keep Poof's retained sprite slots across frames, including a high-water pool for particles. */
export class ScenePainter {
  renderer = createPixiRenderer()
  layer: typeof layers[number] = 'sky'
  private pages: Pages
  private count = 0
  private active = 0
  private slots = 0
  private commands: SceneCommand[] = []
  reduced = matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(pages: Pages) { this.pages = pages }

  async init(canvas: HTMLCanvasElement, assets: AssetSource) {
    await this.renderer.init(canvas, { width: WIDTH, height: HEIGHT, assets, reducedMotion: this.reduced })
    const ids = Object.keys(this.pages).filter(id => !['hero', 'rival', 'broken', 'kit', 'round', 'pilots', 'frame', 'aces'].includes(id))
    await this.renderer.preload(ids)
    const errors = this.renderer.stats().assetErrors
    if (errors.length) throw Error(JSON.stringify(errors))
    const base = createScene({ camera: { x: WIDTH / 2, y: HEIGHT / 2 } })
    const commands: SceneCommand[] = layers.map((id, order) => ({
      op: 'add', node: { kind: 'layer', id, parallax: 1, order, sort: 'depth' },
    }))
    commands.push({ op: 'add', node: { kind: 'light', type: 'ambient', id: 'sun', color: 0xffffff, intensity: 1 } })
    for (const id of ['left', 'right']) {
      commands.push({ op: 'add', node: { kind: 'light', type: 'point', id, color: 0xffffff, intensity: 0, x: 0, y: 0, z: 80, radius: 300 } })
    }
    this.renderer.submit(applyCommands(base, commands).scene)
  }

  light(id: 'left' | 'right', x: number, y: number, color: number, intensity: number) {
    this.commands.push({ op: 'set', kind: 'light', id, patch: { x, y, color, intensity } })
  }

  shake(strength: number, ms: number) {
    this.commands.push({ op: 'effect', effect: { kind: 'shake', durationMs: ms, intensity: strength } })
  }

  flash(color: number, intensity: number, ms: number) {
    this.commands.push({ op: 'effect', effect: { kind: 'flash', durationMs: ms, intensity: intensity * (this.reduced ? 0.25 : 1), color } })
  }

  sprite(texture: string, x: number, y: number, w: number, h: number, style: Style = {}) {
    if (style.opacity !== undefined && style.opacity <= 0) return
    const index = this.count++
    const id = 's' + index
    const page = this.pages[texture]
    const patch = {
      x, y, layer: this.layer, z: -index,
      material: { albedo: texture, blend: style.add ? 'add' : 'normal', tint: style.tint ?? 0xffffff },
      anchorX: style.ax ?? 0.5, anchorY: style.ay ?? 0.5, frame: style.frame,
      scaleX: w / (style.frame?.w ?? page.width), scaleY: h / (style.frame?.h ?? page.height),
      rotation: style.angle ?? 0, alpha: Math.min(1, style.opacity ?? 1), visible: true,
    } satisfies SpritePatch
    if (index < this.slots) this.commands.push({ op: 'set', kind: 'sprite', id, patch })
    else {
      this.commands.push({ op: 'add', node: { kind: 'sprite', id, ...patch } })
      this.slots++
    }
  }

  glow(x: number, y: number, w: number, h: number, tint: number, opacity: number) {
    this.sprite('glow', x, y, w, h, { tint, opacity, add: true })
  }

  streak(x: number, y: number, toX: number, toY: number, size: number, tint: number, opacity = 1) {
    this.sprite('dot', (x + toX) / 2, (y + toY) / 2, Math.hypot(toX - x, toY - y), size,
      { angle: Math.atan2(toY - y, toX - x), tint, opacity })
  }

  submit(elapsed: number) {
    for (let i = this.count; i < this.active; i++) {
      this.commands.push({ op: 'set', kind: 'sprite', id: 's' + i, patch: { visible: false } })
    }
    this.active = this.count
    this.count = 0
    this.commands.push({ op: 'advance', dtMs: elapsed })
    this.renderer.submit(this.commands)
    this.commands.length = 0
  }
}
