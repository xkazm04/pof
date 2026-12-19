import { createPixiRenderer } from '@pof-std/engine-pixi'
import {
  createScene, applyCommands,
  type FrameRect, type SceneCommand, type SpriteNode, type Material, type Renderer
} from '@pof-std/engine-render'
import { makeArt, type Library } from './art.ts'
import { roadAtlas, boostAtlas } from './asphalt.ts'
import { color, type Settings } from './theme.ts'

type Plane = 'sky' | 'surface' | 'roadside' | 'fx'
const planes: Plane[] = ['sky', 'surface', 'roadside', 'fx']

export async function makeView(canvas: HTMLCanvasElement, theme: Settings, reduced: boolean) {
  const renderer = createPixiRenderer()
  const art = await makeArt(theme)
  art.road = roadAtlas(theme.palette)
  art.pad = boostAtlas(theme.palette.turbo)
  if (theme.twist.lastLapDouble) art.double = boostAtlas(theme.palette.accent)
  await renderer.init(canvas, {
    width: 1280, height: 720, reducedMotion: reduced,
    assets: { url: id => './art/' + id + '.webp', load: async id => art[id] }
  })
  await renderer.preload(Object.keys(art))
  const errors = renderer.stats().assetErrors
  if (errors.length) throw Error(JSON.stringify(errors))
  return new View(renderer, art, theme)
}

// Retain the same sprite slots between frames. Each draw only patches
// transforms, materials and atlas frames that have actually changed.
export class View {
  art: Library
  renderer: Renderer
  width = 1280
  height = 720
  commands: SceneCommand[] = []
  private scene = createScene()
  private slots: Record<Plane, string[]> = { sky: [], surface: [], roadside: [], fx: [] }
  private used = { sky: 0, surface: 0, roadside: 0, fx: 0 }
  private materials = new Map<string, Material>()

  constructor(renderer: Renderer, art: Library, theme: Settings) {
    this.art = art
    this.renderer = renderer
    this.scene = createScene({ background: color(theme.palette.background) })
    planes.forEach((id, order) => this.commands.push({
      op: 'add', node: { kind: 'layer', id, parallax: 1, order, sort: id === 'roadside' ? 'depth' : 'none' }
    }))
  }

  resize() {
    const aspect = innerWidth / innerHeight
    this.height = Math.round(Math.max(720, 780 / aspect))
    this.width = Math.round(this.height * aspect)
    this.renderer.resize(this.width, this.height)
    this.commands.push({ op: 'camera', patch: { x: this.width/2, y: this.height/2 } })
  }

  private paint(albedo: string, tint: number, add: boolean) {
    const key = albedo + ':' + tint + (add ? '+' : '')
    let m = this.materials.get(key)
    if (!m) {
      m = { albedo, tint, blend: add ? 'add' : 'normal' }
      this.materials.set(key,m)
    }
    return m
  }

  // Centred sprite in logical pixels. A negative width mirrors the picture.
  put(layer: Plane, texture: string, x: number, y: number, w: number, h: number,
      z = 0, alpha = 1, tint = 0xffffff, rotation = 0, frame?: FrameRect, add = false) {
    const slots = this.slots[layer], n = this.used[layer]++
    const id = slots[n] ?? (slots[n] = layer + n)
    const old = this.scene.sprites[id]
    const scaleX = w / (frame?.w ?? this.art[texture].width)
    const scaleY = h / (frame?.h ?? this.art[texture].height)
    const material = this.paint(texture, tint, add)
    if (!old) {
      const node: SpriteNode = { id, layer, kind: 'sprite', material, x, y, z, scaleX, scaleY, alpha, rotation, frame }
      this.commands.push({ op: 'add', node })
    } else if (old.x !== x || old.y !== y || old.z !== z || old.scaleX !== scaleX ||
               old.scaleY !== scaleY || old.alpha !== alpha || old.rotation !== rotation ||
               old.frame !== frame || old.material !== material || old.visible === false) {
      this.commands.push({ op: 'set', kind: 'sprite', id, patch: { material, x, y, z,
        scaleX, scaleY, alpha, rotation, frame, visible: true } })
    }
  }

  effect(kind: 'flash'|'shake', durationMs: number, intensity: number, color?: number) {
    this.commands.push({ op: 'effect', effect: { kind, durationMs, intensity, color } })
  }

  submit(ms: number) {
    for (const plane of planes) {
      const ids = this.slots[plane]
      for (let i = this.used[plane]; i < ids.length; i++) {
        const id = ids[i]
        if (this.scene.sprites[id]?.visible !== false) {
          this.commands.push({ op: 'set', kind: 'sprite', id, patch: { visible: false } })
        }
      }
      this.used[plane] = 0
    }
    if (ms > 0) this.commands.push({ op: 'advance', dtMs: ms })
    const { scene, issues } = applyCommands(this.scene, this.commands)
    if (issues.length) throw Error(JSON.stringify(issues[0]))
    this.scene = scene
    this.renderer.submit(scene)
    this.commands.length = 0
  }
}
