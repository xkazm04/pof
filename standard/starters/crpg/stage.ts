import { createPixiRenderer } from '@pof-std/engine-pixi'
import type { FidelityTier } from '@pof-std/contracts'
import { applyCommands, createScene, type FrameRect, type SceneCommand, type SpriteFields } from '@pof-std/engine-render'
import { SECOND_TOLL, type Cue } from './adventure.ts'
import { ARENA, BELL, WARDEN, clamp, dist, passed, type Courtyard, type Point } from './courtyard.ts'
import { paint, palette, preset, rules } from './theme.ts'
import { pages, source } from './textures.ts'

type Particle = { x: number, y: number, vx: number, vy: number, age: number, max: number, color: number }
const twoPi = Math.PI * 2
const gold = paint(palette.accent), warmth = paint(palette.sunlight), spirit = paint(palette.spirit)
const ease = (n: number) => 1 - (1 - clamp(n, 0, 1)) ** 3
const smooth = (n: number) => n * n * (3 - 2 * n)
const blend = (from: number, to: number, t: number) => from + (to - from) * t
const noise = (i: number) => (Math.sin(i * 83.137) * 43758.5453) % 1 + 1
const objectFrames: FrameRect[] = Array.from({ length: 9 }, (_, i) =>
  ({ x: i % 3 * 300, y: Math.floor(i / 3) * 300, w: 300, h: i === 3 ? 272 : 300 }))
const actorFrames: FrameRect[] = Array.from({ length: 6 }, (_, i) =>
  ({ x: i % 3 * 350, y: Math.floor(i / 3) * 268, w: 350, h: 268 }))
const strides: FrameRect[] = Array.from({ length: 6 }, (_, i) =>
  ({ x: i % 3 * 192, y: Math.floor(i / 3) * 166, w: 192, h: 166 }))
const poses = {
  parry: { frame: { x: 0, y: 0, w: 256, h: 242 }, footX: 123, footY: 233, size: 1.03 },
  reach: { frame: { x: 256, y: 0, w: 256, h: 242 }, footX: 130, footY: 234, size: 1.12 },
  windup: { frame: { x: 0, y: 242, w: 256, h: 270 }, footX: 126, footY: 255, size: 1.18 },
  kneel: { frame: { x: 256, y: 242, w: 256, h: 270 }, footX: 121, footY: 255, size: 1.06 },
  stagger: { frame: { x: 0, y: 0, w: 240, h: 256 }, footX: 136, footY: 230, size: 1.04 },
  down: { frame: { x: 240, y: 0, w: 272, h: 256 }, footX: 107, footY: 229, size: 1.06 },
}
const horses = [
  { x: 0, y: 7, w: 212, h: 164 }, { x: 212, y: 10, w: 212, h: 164 },
  { x: 0, y: 201, w: 212, h: 164 }, { x: 212, y: 180, w: 212, h: 178 },
]
const ranks = [
  { count: 50, duration: 4.1, scale: .18, stills: 10 },
  { count: 30, duration: 3.5, scale: .43, stills: 7 },
  { count: 20, duration: 3.05, scale: .83, stills: 4 },
]
const anchors = [260, 263, 275, 258, 259, 261, 286, 267, 270]

/** The scene is entirely engine-render nodes. The adapter owns the GPU resources. */
export class Stage {
  world: Courtyard
  renderer = createPixiRenderer()
  private motion = matchMedia('(prefers-reduced-motion: reduce)')
  private get reduced() { return this.motion.matches }
  private density = 1
  private scene = createScene({ camera: { x: 640, y: 360 }, background: paint(palette.background) })
  private commands: SceneCommand[] = []
  private active = new Set<string>()
  private time = 0
  private distance = 0
  private focus = 0
  private anim = ''
  private actionTime = -2
  private passage = 0
  private age = -1
  private get night() { return ease((this.age - .08) / 2.4) }
  private particles: Particle[] = []
  private burstPool: Particle[] = []
  private shake = 0
  private flash = 0
  private flashColor = gold

  constructor(world: Courtyard) { this.world = world }

  async init(canvas: HTMLCanvasElement) {
    await this.renderer.init(canvas, { width: 1280, height: 720, assets: source, reducedMotion: this.reduced })
    this.motion.addEventListener('change', () => this.renderer.setReducedMotion(this.reduced))
    await this.renderer.preload(pages)
    const errors = this.renderer.stats().assetErrors
    if (errors.length) throw new Error(JSON.stringify(errors))
    for (const [order, id] of ['sky', 'floor', 'units', 'effects'].entries()) {
      this.commands.push({ op: 'add', node: { kind: 'layer', id, parallax: 1, order, sort: id === 'units' ? 'y' : 'none' } })
    }
    this.draw(0)
  }

  setTier(tier: FidelityTier) {
    this.renderer.setTier(tier)
    this.density = { full: 1, reduced: .62, floor: .33 }[tier]
  }

  reset() {
    this.anim = ''
    this.focus = 0
    this.passage = this.world.game.passed ? 1 : 0
    this.age = -1
    this.particles.length = 0
  }

  private sprite(id: string, fields: SpriteFields) {
    this.active.add(id)
    if (this.scene.sprites[id]) this.commands.push({ op: 'set', kind: 'sprite', id, patch: fields })
    else this.commands.push({ op: 'add', node: { kind: 'sprite', id, ...fields } })
  }

  private mask(id: string, texture: string, x: number, y: number, w: number, h: number,
    tint: number, alpha: number, rotation = 0, layer = 'effects', add = true) {
    if (alpha <= 0) return
    this.sprite(id, { layer, x, y, z: 0, scaleX: w/160, scaleY: h/160, rotation, alpha,
      material: { albedo: texture, blend: add ? 'add' : 'normal', tint } })
  }

  private shadow(id: string, x: number, y: number, size: number, alpha = 1) {
    this.mask(id + '-shade', 'halo', x, y-1, size * 2.2, size * .5, 0x08061c, alpha, 0, 'floor', false)
    this.mask(id + '-dark', 'halo', x, y-1, size * 1.4, size * .31, 0x060517, alpha * .92, 0, 'floor', false)
  }

  private object(id: string, frame: number, x: number, y: number, scale: number, alpha = 1) {
    if (alpha <= 0) return
    this.shadow(id, x, y, scale * 255, alpha)
    const tint = frame === 3 || frame === 6 ? 0xffffff : this.nightTint
    this.sprite(id, { layer: 'units', material: { albedo: 'objects', blend: 'normal', tint },
      frame: objectFrames[frame], x, y, z: 0, anchorY: anchors[frame] / objectFrames[frame].h, alpha, scaleX: scale, scaleY: scale })
  }

  private actor(id: string, frame: number, x: number, y: number, scale: number,
    direction = 1, alpha = 1, tint = 0xffffff, tilt = 0, lift = 0) {
    if (!alpha) return
    this.shadow(id, x, y, scale * 215, alpha)
    const breath = this.reduced ? 1 : 1 + Math.sin(this.time * 2.7 + frame) * .009
    this.sprite(id, { layer: 'units', material: { albedo: 'actors', blend: 'normal', tint },
      frame: actorFrames[frame], x, y: y - lift, z: -1, anchorY: 264/268,
      anchorX: [177, 175, 129, 148, 213, 160][frame] / 350,
      scaleX: direction * scale, scaleY: scale * breath, rotation: tilt, alpha })
  }

  private pose(id: string, name: keyof typeof poses, x: number, y: number, scale: number, alpha = 1, tint = 0xffffff) {
    const albedo = name === 'stagger' || name === 'down' ? 'fall' : 'reactions'
    const { frame, footX, footY, size } = poses[name]
    this.shadow(id, x, y, scale * 215, alpha)
    this.sprite(id, { layer: 'units', material: { albedo, blend: 'normal', tint },
      frame, x, y, z: -1, anchorY: footY / frame.h, anchorX: footX / frame.w, rotation: 0,
      scaleX: scale * size, scaleY: scale * size, alpha })
  }

  private running(x: number, y: number, scale: number, direction: number) {
    const frame = Math.floor(this.distance / 18) % 6
    const phase = this.distance / 54
    this.shadow('hero', x, y, scale * 205)
    const lift = this.reduced ? 0 : (1 + Math.cos(phase * twoPi)) * 3.75
    this.sprite('hero', { layer: 'units', material: { albedo: 'stride', blend: 'normal' },
      frame: strides[frame], x, y: y - lift, z: -1, anchorY: 158/166, anchorX: .5, rotation: 0,
      scaleX: direction * scale * 1.53, scaleY: scale * 1.53 })
    if (this.reduced) return
    for (let i = 0; i < 5; i++) {
      const t = (phase + i*.27) % 1
      this.mask('dust'+i, 'halo', x - (10 + t*40)*direction, y - 10*t - 4*Math.sin(i), 22+t*21,
        8+14*t, 0xffc19b, .27*(1-t))
    }
  }

  private fire(id: string, x: number, y: number, size: number) {
    const t = this.reduced ? 0 : this.time
    this.mask(id + 'light', 'halo', x, y, size, size * .9, warmth, .52 + .08 * Math.sin(t * 11))
    if (this.reduced) return
    for (let i = 1; i < 10 * this.density; i++) {
      const p = (t * .7 + i * .381) % 1
      this.mask(id+i, 'fleck', x + (noise(i)-1) * 15 + Math.sin(i + p * 4) * 8, y - 59*p,
        2, 4, warmth, 1 - p, .34)
    }
  }

  private bell() {
    // Swing about the crossbar. The rope hangs from the moving clapper.
    const x = BELL.x, y = 81
    const swing = (time: number) => time < 0 ? 0 : .36 * Math.sin(time*5.51) * Math.exp(-1.05*time)
    const tolls = (delay: number) => swing(this.age - delay) +
      (this.world.game.run.secondToll ? swing(this.age - SECOND_TOLL - delay) : 0)
    const angle = this.reduced ? 0 : .009 * Math.sin(this.time * 2.2) + tolls(0)
    const rope = this.reduced ? 0 : .03 * Math.sin(this.time * 2.2 - .7) + tolls(.13) * 1.45
    const material = { albedo: 'bell', blend: 'normal' as const, tint: this.nightTint }
    this.sprite('pull', { layer: 'floor', material, x: x - Math.sin(angle)*125,
      y: y + Math.cos(angle)*125, z: 0, rotation: rope, anchorY: 0, scaleX: .68, scaleY: .46,
      frame: { x: 100, y: 250, w: 56, h: 206 } })
    this.sprite('bronze', { layer: 'floor', material, x, y, z: 0, rotation: angle,
      anchorY: 27/251, scaleX: .568, scaleY: .568, frame: { x: 0, y: 0, w: 256, h: 251 } })
  }

  private decorate() {
    const game = this.world.game
    const a = 1 - this.focus, t = this.reduced ? 0 : this.time
    this.object('tent', 8, 63, 408, .66)
    this.object('crates', 4, 36, 466, .46)
    this.object('ruin', 7, 1260, 433, .55)
    this.object('wheel', 5, 1181, 565, .65)
    this.object('bank', 7, 289, 682, .68)
    this.object('brazier', 6, 609, 643, .55)
    this.fire('flame', 610, 520, 134)
    this.object('camp', 3, 113, 520, .44)
    this.fire('campfire', 113, 461, 180)
    this.object('cairn', 2, 494, 381, .43, a)
    this.object('loot', game.run.kit === 'none' ? 0 : 1, 750, 562, .44, a)
    this.actor('elder', 5, 206, 403, .47)
    this.mask('lantern', 'halo', 239, 322, 85, 85, warmth, .46 + .08 * Math.sin(t * 5))
    this.mask('sun', 'halo', 740, 112, 320, 280, warmth, (1-this.night) * (.17 + .026 * Math.sin(t)))
    if (a <= 0) return
    if (!game.run.inscription) this.glint('stone', 479, 304, a)
    if (game.run.kit === 'none') this.glint('chest', 744, 502, a)
    if (game.passed && this.age < 0) this.glint('rope', BELL.x, 278, a)
  }

  private glint(id: string, x: number, y: number, alpha: number) {
    const p = this.reduced ? .6 : Math.pow(Math.cos(this.time * 1.9 + x), 6)
    this.mask(id + '-glow', 'halo', x, y, 80, 80, warmth, alpha * (.22 + .36*p))
    this.mask(id + '-star', 'spark', x, y, 13 + 19*p, 20 + 20*p, 0xfff0ac, alpha * (.65 + .35*p), p * .3)
  }

  private footsteps() {
    const { path, hero } = this.world
    if (!path.length) return
    // Measure back from the target so the dots stay fixed as the courier moves.
    const pt = path[path.length - 1]
    this.mask('target', 'ring', pt.x, pt.y, 52, 18, gold, .7, 0, 'floor')
    this.mask('target-lit', 'halo', pt.x, pt.y, 32, 18, warmth, .9, 0, 'floor')
    let remaining = 30, dot = 0
    for (let i = path.length - 1; i >= 0; i--) {
      const a = path[i], b = path[i-1] ?? hero
      const d = dist(a, b)
      while (remaining < d) {
        const x = blend(a.x, b.x, remaining/d), y = blend(a.y, b.y, remaining/d)
        const alpha = clamp((Math.hypot(x-hero.x,y-hero.y) - 41) / 75, 0, .8)
        this.mask('step'+dot++, 'fleck', x, y, 4, 4, gold, alpha, .785, 'floor')
        remaining += 28
      }
      remaining -= d
    }
  }

  private drawCast() {
    const { hero, game, moving, facing } = this.world
    const t = this.time, k = smooth(this.focus)
    const pass = this.passage
    const u = (t - this.actionTime)
    const attack = this.anim === 'heavy' || this.anim === 'slash'
    const ready = this.anim === 'swing' && game.intent.damage > 0 && u <= .55
    const respond = this.anim === 'hurt' || this.anim === 'counter'
    const swing = u < .32 && respond
    const lunge = this.reduced ? 0 : Math.sin(Math.PI * Math.min(1, u / .33))
    const hit = Math.max(0, 1 - u / .28)
    const recoil = this.reduced ? 0 : 17 * Math.sin(hit * Math.PI)
    const hx = blend(hero.x, ARENA.hero.x, k) + (attack ? lunge * 72 : respond ? -recoil : 0)
    const hy = blend(hero.y, ARENA.hero.y, k)
    const wx = blend(blend(WARDEN.x, passed.x, pass), ARENA.warden.x, k) +
      (this.reduced ? 0 : attack ? recoil : swing ? -63 * hit : ready ? ease(u * 3) * 15 : 0)
    const wy = blend(blend(WARDEN.y, passed.y, pass), ARENA.warden.y, k)
    const opacity = game.run.route === 'duel' ? 1 - pass : game.run.secondToll ? 1 - ease(this.age - SECOND_TOLL) : 1

    this.footsteps()
    const size = .51 + (hy - 435) * .00044
    const alpha = this.reduced ? .78 : .78 + Math.sin(t * 3) * .11
    this.mask('selected', 'halo', hx, hy, 151, 53, gold, .24, 0, 'floor')
    this.mask('circle', 'ring', hx, hy, 99, 31, gold, alpha, 0, 'floor')
    this.mask('circle-soft', 'ring', hx, hy, 108, 38, warmth, .38, 0, 'floor')

    const heroFrame = attack && u < .24 ? 2 : 0
    const dead = game.page === 'lost' || game.beat === 'defeat'
    const defending = game.page === 'combat' && game.duel.shield > 0 && !dead && heroFrame === 0 && game.beat !== 'victory'
    if (game.page === 'bell' || (this.age >= 0 && this.age < .08)) this.pose('hero', 'reach', hx, hy, size)
    else if (moving) this.running(hx, hy, size, facing)
    else if (this.anim === 'hurt' && u < .27) this.pose('hero', 'stagger', hx, hy, size, 1, hit > .4 ? 0xff7766 : 0xffffff)
    else if (dead) this.pose('hero', 'down', hx, hy, size)
    else if (defending) this.pose('hero', 'parry', hx, hy, size)
    else this.actor('hero', heroFrame, hx, hy, size, this.age > .52 ? -1 : k > 0 ? 1 : facing)
    if ((game.run.route === 'duel' && pass < 1) || (game.beat === 'victory' && u > .22)) {
      this.pose('knight', 'kneel', wx, wy, .555, opacity)
    } else if (ready) this.pose('knight', 'windup', wx, wy, .555)
    else this.actor('knight', swing ? 4 : 3, wx, wy, .555, 1, opacity,
      (attack || this.anim === 'counter') && hit > .4 ? 0xff937d : 0xffffff,
      attack ? hit * .14 : 0)

    if (defending) {
      this.mask('defence', 'arc', hx+3, hy-57, 110, 125, spirit, .87)
      this.mask('block', 'halo', hx+35, hy-57, 112, 132, spirit, .31)
    }
    if (ready) this.mask('charge', 'halo', wx-20, wy-80, 148, 180, 0xff5921, ease(u * 2) * .84)
    if (hit && (attack || swing)) {
      this.mask('slash', 'arc', (hx+wx)/2, hy-63, 135, 117, attack ? gold : 0xff8353, hit, attack ? u*5-.4 : Math.PI-u*5)
    }
  }

  private weather() {
    if (this.reduced) return
    const t = this.time
    if (preset?.weather === 'snow') {
      for (let i = 1; i <= 82 * this.density; i++) {
        const depth = 1 + i%5
        const p = (t*(.045 + depth*.018) + i*.713) % 1
        const x = 1320 * (noise(i)/2) + 108*p + 24*Math.sin(p*14+i*2) - 74
        this.mask('flake'+i, 'fleck', x, p*720, 1 + depth*.58, 1 + depth*.72, 0xf0faff,
          (.42 + depth*.08) * Math.min(1, p*12, (1-p)*10), t+i*.54)
      }
      return
    }
    if (preset?.weather === 'fireflies') {
      for (let i = 0; i < 24 * this.density; i++) {
        const x = 640*noise(i) + 25*Math.sin(t*.73+i)
        const y = 316 + 132*noise(i*2) + 17*Math.sin(i + t*.94)
        const pulse = .5 + .5*Math.sin(t*2.35 + i*4.8)
        this.mask('insect'+i, 'halo', x, y, 34, 34, gold, pulse*.48)
        this.mask('light'+i, 'fleck', x, y, 3, 3, gold, pulse)
      }
      return
    }
    if (preset?.weather === 'clear') return
    for (let i = 1; i <= 25 * this.density; i++) {
      const p = (t * (.047 + .026 * (i%4)) + i * .1123) % 1
      const x = 472 * noise(i) + p*344 + 32 * Math.sin(p*15 + i*2) - 147
      const y = p * 656 + Math.cos(i + p*twoPi*4) * 15
      const size = 5 + i%7
      this.mask('leaf' + i, 'leaf', x, y, size, size * Math.cos(i + t*2), i % 2 ? warmth : 0xe15d26,
        .92 * Math.min(1, p*10, (1-p)*9), i + t * 1.5, 'effects', false)
    }
  }

  private burst(at: Point, color: number, count: number) {
    if (this.reduced) return
    count = Math.ceil(count * this.density)
    for (let i = 0; i < count; i++) {
      const angle = twoPi * i / count
      const speed = 80 + noise(i*3) * 76
      const p = this.burstPool.pop() ?? {} as Particle
      Object.assign(p, { x: at.x, y: at.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed-70,
        color, age: 0, max: .35 + noise(i) * .24 })
      this.particles.push(p)
    }
  }

  private sparks(dt: number) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]
      p.age += dt
      if (p.age >= p.max) {
        this.particles.splice(i, 1)
        this.burstPool.push(p)
        continue
      }
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vy += 392 * dt
      const life = 1 - p.age / p.max
      this.mask('burst' + i, i%3 ? 'fleck' : 'spark', p.x, p.y, life * 12,
        i%3 ? 3 : life * 15, p.color, Math.min(1, life*2), Math.atan2(p.vy, p.vx))
    }
  }

  cue(event: Cue) {
    const { hero } = this.world
    if (event.kind === 'combat') {
      this.anim = event.move
      this.actionTime = this.time
      const enemy = ['heavy','slash','counter'].includes(event.move)
      const target = enemy ? ARENA.warden : ARENA.hero
      const big = ['heavy','counter','hurt'].includes(event.move)
      this.flashColor = event.move === 'hurt' ? 0xff3825 : enemy ? gold : spirit
      if (!['swing','rest'].includes(event.move)) {
        this.burst({ x: target.x, y: target.y - 66 }, this.flashColor, big ? 34 : 19)
        this.flash = big ? .23 : .12
        if (enemy || event.move === 'hurt') this.shake = big ? 10 : 4
      }
    } else if (event.kind === 'reward' || event.kind === 'pass' || event.kind === 'fall') {
      const at = event.kind === 'reward' ? hero : event.kind === 'fall' ? ARENA.warden : WARDEN
      this.flashColor = event.kind === 'pass' ? spirit : gold
      this.burst({ x: at.x, y: at.y - 65 }, this.flashColor, 38)
      this.flash = .16
    } else if (event.kind === 'ring') {
      this.age = 0
      this.pulse(gold)
    } else if (event.kind === 'lose') {
      this.flash = .3
      this.flashColor = 0xd03347
    }
  }

  private pulse(color: number) {
    this.burst(BELL, color, 62)
    this.flashColor = color
    this.flash = .56
    this.shake = 14
  }

  private get nightTint() {
    const n = this.night
    if (!n) return paint(palette.world)
    return ((255 - 112*n) << 16) | ((255 - 72*n) << 8) | 254
  }

  private afterDark() {
    if (this.night <= 0) return
    this.sprite('evening', { layer: 'sky', x: 640, y: 360, z: 0,
      alpha: this.night, material: { albedo: 'moonrise', blend: 'normal' } })
    // The lost villagers' lights trace a winding trail through the mist.
    for (let i = 1; i < 47; i += this.density < .5 ? 2 : 1) {
      const t = i / 47
      const x = 364 + t*466 + 13*Math.sin(t*20)
      const y = 282 - t*67 + 14*Math.sin(t*13) + 3*(noise(i)-1)
      const alpha = clamp((this.age-.48)*2 - t*2, 0, 1)
      const flicker = this.reduced ? 1 : .91 + .09 * Math.sin(i*53 + this.age*4)
      this.mask('lantern-' + i, 'halo', x, y, 17, 15, warmth, .53*alpha*flicker, 0, 'sky')
      this.mask('torch-' + i, 'fleck', x, y, 2.45-t, 3.2-1.5*t, 0xffbc53, alpha, 0, 'sky')
    }
    const wait = this.age - SECOND_TOLL
    if (!this.world.game.run.secondToll || wait < 0) return
    if (!this.reduced && wait < 2.4 && this.world.game.run.route !== 'duel') {
      // The light in the helm breaks into sparks that rise toward the riders.
      this.mask('visor', 'halo', passed.x, passed.y-83, 171, 240, spirit, Math.max(0, .92-wait))
      for (let i = 0; i < 30 * this.density; i++) {
        const p = (wait - .36 * noise(i)) / 1.6
        if (p <= 0 || p >= 1) continue
        const x = passed.x + 39*(noise(i*2)-1) - 117*p*p + 16*Math.sin(i+p*9)
        this.mask('soul'+i, 'spark', x, passed.y-25-i*3-252*p, 6, 14, spirit, Math.sin(p*Math.PI), -.46*p)
      }
    }

    // Three ranks reach the castle in perspective. The last rider tips a gauntlet.
    if (wait > 16.4 && !this.reduced) return
    for (let rank = 0; rank < ranks.length; rank++) {
      const { count, duration, scale, stills } = ranks[rank]
      for (let i = 0; i < count; i++) {
        const last = rank === 2 && i === (this.reduced ? 1 : count - 1)
        const start = last ? 13.25 : i * 11.6 / count + rank * .18
        const progress = this.reduced ? (i + .4) / stills : (wait - start) / duration
        if (progress < 0 || progress > 1) continue
        const id = 'rank' + rank + '-' + i
        const run = progress * (1.55 - progress * .55)
        const x = 290 + run*555
        const y = 211 - rank*40 - (37+rank*29)*Math.sin(Math.PI*run) + run*rank*27 + (last ? 16 : 0)
        const size = scale * (1 - .66*run) * (last ? 1.32 : 1)
        const alpha = Math.min(1, progress*6, (1-progress)*4.1) * (.35 + .29*rank)
        const frame = last ? 3 : this.reduced ? i%3 : Math.floor((wait - start)*9) % 3
        this.mask(id+'-glow', 'halo', x-26*size, y, 370*size, 226*size, spirit, .47*alpha, 0, 'sky')
        this.sprite(id, { layer: 'sky', material: { albedo: 'riders', blend: 'add' },
          frame: horses[frame], x, y: y-[1, 8, 11, -8][frame]*size,
          scaleX: size, scaleY: size, alpha, z: 0 })
        if (last) {
          this.mask('salute', 'spark', x+31*size, y-52*size, 22*size, 28*size, gold, alpha, 0, 'sky')
          this.mask('reply', 'halo', 239, 322, 158, 158, warmth, .86*alpha)
        }
      }
    }
  }

  private resonate(dt: number) {
    if (this.age < 0) return
    const double = this.world.game.run.secondToll
    if (double && this.age < SECOND_TOLL && this.age + dt >= SECOND_TOLL) this.pulse(spirit)
    this.age += dt
    for (let i = 0; !this.reduced && i < (double ? 6 : 3); i++) {
      const age = this.age - (i >= 3 ? SECOND_TOLL : 0) - (i % 3) * .17
      if (age < 0 || age > 2) continue
      const size = 150 + 1460 * age
      this.mask('wave'+i, 'ring', BELL.x, BELL.y, size, size * .72,
        i < 3 ? gold : spirit, .71 * (1-age/2) ** 2)
    }
    const color = double && this.age > SECOND_TOLL ? spirit : gold
    this.mask('bell-light', 'halo', BELL.x, BELL.y, 510, 480, color,
      this.reduced ? .36 : .4 + .26 * Math.cos(this.age * 4))
  }

  draw(dt: number) {
    this.time += dt
    this.distance = this.world.moving ? this.distance + rules.walkSpeed * dt : 0
    this.active.clear()
    const { game } = this.world
    const battle = game.page === 'combat' || game.page === 'lost' || game.page === 'yield'
    this.focus = clamp(this.focus + (battle ? 1 : -1) * dt * (this.reduced ? 60 : 2.4), 0, 1)
    if (game.passed && game.page !== 'yield') this.passage = Math.min(1, this.passage + dt * 1.65)
    const k = smooth(this.focus)
    this.commands.push({ op: 'advance', dtMs: dt * 1000 },
      { op: 'camera', patch: { x: 640, y: 360 + 64 * k, zoom: 1 + .72 * k } })

    this.sprite('view', { layer: 'sky', x: 640, y: 360, z: 0, material: {
      albedo: 'outpost', tint: paint(palette.world), blend: 'normal' }, scaleX: 1280/1672, scaleY: 720/941 })
    this.afterDark()
    this.bell()
    this.decorate()
    this.drawCast()
    this.weather()
    this.resonate(dt)
    this.sparks(dt)
    if (this.shake && !this.reduced) this.commands.push({ op: 'effect', effect: { kind: 'shake', intensity: this.shake, durationMs: 275 } })
    if (this.flash) this.commands.push({ op: 'effect', effect: {
      kind: 'flash', intensity: this.reduced ? .06 : this.flash, color: this.flashColor, durationMs: this.flash > .4 ? 680 : 208 } })
    this.flash = this.shake = 0

    for (const id in this.scene.sprites) if (!this.active.has(id)) this.commands.push({ op: 'remove', id })
    const { scene, issues } = applyCommands(this.scene, this.commands)
    if (issues.length) throw new Error(JSON.stringify(issues))
    this.scene = scene
    this.renderer.submit(scene)
    this.commands.length = 0
  }
}
