import { createPixiRenderer } from '@pof-std/engine-pixi'
import { applyCommands, createScene, type AssetSource, type SceneCommand, type SpritePatch } from '@pof-std/engine-render'
import { party } from './battle.ts'
import { art } from './art.ts'
import type { Director } from './director.ts'
import { paint, ease } from './effects.ts'

export type Point = { x: number, y: number }
export type Body = Point & { height: number, width: number }
export const color = (hex: string) => parseInt(hex.slice(1),16)
const W = 1280
const poses = ['veyr', 'roar', ...party, ...party.map(k => k + '-cast')]

// Static soft shadows and the active hero's light ring are textures on the ground layer.
function ground(kind: string) {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const p = c.getContext('2d')!
  const ring = kind === 'ring'
  const grad = p.createRadialGradient(128,128,0,128,128,128)
  const stops: [number,string][] = ring ? [[0,'#fff0'],[.56,'#fff2'],[.72,'#fff7'],[.78,'#fffa'],[.86,'#fff3'],[1,'#fff0']]
    : [[0,'#111127fa'],[.55,'#15102baa'],[1,'#160d2700']]
  for (const [at,ink] of stops) grad.addColorStop(at,ink)
  p.fillStyle = grad
  p.fillRect(0,0,256,256)
  if (ring) {
    p.strokeStyle = '#fff'
    for (const radius of [100,113]) {
      p.lineWidth = radius === 100 ? 6 : 2
      p.beginPath()
      p.arc(128,128,radius,0,Math.PI*2)
      p.stroke()
    }
  }
  return c
}

export async function makeStage(g: Director, world: HTMLCanvasElement, overlay: HTMLCanvasElement) {
  const renderer = createPixiRenderer()
  const ctx = overlay.getContext('2d')!
  const textures = new Map<string, HTMLImageElement | HTMLCanvasElement>()
  const assets: AssetSource = {
    url: art,
    async load(id) {
      if (id === 'ring' || id === 'shadow') return ground(id)
      const image = new Image()
      image.crossOrigin = 'anonymous'
      image.src = this.url(id)
      await image.decode()
      textures.set(id, image)
      return image
    }
  }
  let H = 530
  const palette = g.rules.palette
  await renderer.init(world, { width: W, height: H, assets, reducedMotion: g.reduced })
  await renderer.preload(['sky', 'eclipse', 'sunrise', 'icon-shield', 'shadow', 'ring', ...poses])
  const errors = renderer.stats().assetErrors
  if (errors.length) throw Error(JSON.stringify(errors))

  let commands: SceneCommand[] = []
  function sprite(id: string, layer: string, albedo: string, z = 0, patch: SpritePatch = {}) {
    commands.push({ op: 'add', node: { id, kind: 'sprite', layer, material: { albedo, blend: 'normal' }, z, x: W/2, y: H/2, ...patch } })
  }
  for (const [order, id] of ['air', 'ground', 'actors'].entries()) {
    commands.push({ op: 'add', node: { id, kind: 'layer', parallax: 1, order, sort: 'depth' } })
  }
  sprite('horizon', 'air', 'sky', 1)
  sprite('night', 'air', 'eclipse', 0, { alpha: 0 })
  sprite('dawn', 'air', 'sunrise', -1, { visible: false })
  const actors = [...party, 'veyr']
  const bodies: Body[] = actors.map(() => ({ x: 0, y: 0, height: 0, width: 0 }))
  actors.forEach((name, i) => {
    sprite('shade'+i, 'ground', 'shadow', 1)
    sprite('body'+i, 'actors', name, i, { anchorY: 1 })
    if (i < 3) sprite('ward'+i, 'actors', 'icon-shield', -2, { visible: false })
  })
  sprite('light', 'ground', 'ring', 0, { material: { albedo: 'ring', blend: 'add', tint: color(palette.accent) } })
  const init = applyCommands(createScene({ camera: { x: W/2, y: H/2 }, background: color(palette.background) }), commands)
  if (init.issues.length) throw Error(JSON.stringify(init.issues))
  renderer.submit(init.scene)
  commands = []
  function set(id: string, patch: SpritePatch) { commands.push({ op: 'set', kind: 'sprite', id, patch }) }

  function resize() {
    H = Math.round(W * world.clientHeight / world.clientWidth)
    renderer.resize(W, H)
    overlay.width = W
    overlay.height = H
    commands.push({ op: 'camera', patch:{ x: W/2, y: H/2 } })
    for (const [key, id] of [['sky','horizon'], ['eclipse','night']]) {
      const image = textures.get(key)!
      const scale = 1.035 * Math.max(W / image.width, H / image.height)
      set(id, { y: H*.62 - image.height * scale * .12, scaleX: scale, scaleY: scale })
    }
    const ending = textures.get('sunrise')!
    const scale = Math.max(W/ending.width, H/ending.height)
    set('dawn',{ scaleX:scale, scaleY:scale, y:H/2 })
  }

  let previous = 0
  let lastHit = -1
  let night = -1
  function draw() {
    const dt = g.frame - previous
    previous = g.frame
    commands.push({ op: 'advance', dtMs: dt * 1000/60 })
    const s = g.battle, c = g.clip, move = c?.move
    const age = g.age
    const impact = c ? age - c.impact : -1000
    const hit = impact >= 0
    const skill = move === 'special'
    const enemy = move === 'dragon'
    const team = move === 'chorus'
    const thump = hit && impact < 20 ? Math.sin(Math.PI * ease(impact/20)) : 0
    const now = g.reduced ? 0 : g.frame/60
    const strength = g.reduced ? 0 : 1
    const target = c?.before.actor ?? s.actor
    const acting = team || enemy || move === 'eclipse' || s.result ? -1 : target
    const lost = g.ended && s.result !== 'victory'
    const lighting = move === 'eclipse' ? ease(age/72) : s.eclipseRound ? 1 : lost ? ease((g.frame-g.endAt)/48) : 0
    if (lighting !== night) {
      set('night', { alpha: lighting, visible: lighting > 0 })
      set('horizon', { visible: lighting < 1 })
      night = lighting
    }
    const blow = skill || team || enemy
    const won = g.ended && s.result === 'victory'
    set('dawn', { visible: won })
    if (won && dt && g.frame-g.endAt < dt && !g.reduced) {
      commands.push({ op: 'effect', effect: { kind: 'flash', durationMs: 760, intensity: .95, color: 0xfff0cc } })
    }
    if (c && hit && lastHit !== c.start && move !== 'guard') {
      lastHit = c.start
      if (!g.reduced) {
        commands.push({ op: 'effect', effect: { kind: 'shake', durationMs: team ? 450 : 235, intensity: team ? 16 : blow ? 9 : 5 } })
        commands.push({ op: 'effect', effect: { kind: 'flash', durationMs: team ? 400 : 170, intensity: team ? .65 : .26, color: enemy ? 0xff9a78 : 0xfff1cf } })
      }
    }
    const tall = H > 720
    const depth = tall ? Math.min(1.28, H / 650) : Math.min(1.06, (H - 84) / 440)
    const attack = move === 'attack' || skill || team
    const lunge = strength * (ease((impact + 15) / 13) - ease((impact - 7) / 19))
    const windup = c && !hit ? Math.sin(Math.PI * age / c.impact) : 0
    const floor = H * .87
    const x = tall ? [735, 949, 1138, 305] : [792, 965, 1132, 308]
    const y = tall ? [floor+30, floor-135*depth, floor+4, floor-36] : [floor+7, floor-54*depth, floor-1, floor]
    for (let i=0; i<4; i++) {
      const dragon = i === 3
      const isAttacking = dragon ? enemy : attack && (target === i || team)
      const harmed = c && hit && (dragon ? s.boss < c.before.boss : s.hp[i] < c.before.hp[i])
      const down = dragon ? !s.boss : !s.hp[i]
      const blink = harmed && impact < 11
      const cast = isAttacking && impact >= (dragon ? -60 : skill || team ? -59 : -12) && impact < (dragon ? 28 : 19)
      const pose = cast ? dragon ? 'roar' : actors[i] + '-cast' : actors[i]
      const image = textures.get(pose)!
      const body = bodies[i]
      const waver = Math.sin(now * (dragon ? 1.94 : 2.64) + i*2.7)
      const base = (cast ? [183, 238, 230, 357] : [232, 241, 238, 349])[i] * depth
      body.height = base * (1 + waver*.009)
      body.width = image.width * base / image.height
      body.x = x[i] + waver * 1.5
      body.y = y[i]
      if (isAttacking) {
        body.x += lunge * [ -296, -46, -40, 65 ][i] + strength * windup * (dragon ? -20 : 10)
        body.y -= strength * (windup * [10, 28, 12, 0][i] + (i === 0 && !hit ? 16*Math.sin(lunge*Math.PI) : 0))
      }
      if (harmed) body.x += (dragon ? -24 : 30) * thump * strength
      const alpha = won ? 0 : down ? dragon ? 1 - ease(impact/43) : .42 : 1
      const tint = blink ? (dragon ? 0xffb392 : 0xff8888) : down ? 0x7d86ac : 0xffffff
      set('body'+i, { x: body.x, y: body.y, scaleX: body.width/image.width, scaleY: body.height/image.height,
        rotation: (down && !dragon ? .14 : waver*.006) + (harmed ? (dragon ? -.06 : .09)*thump*strength : 0),
        z: isAttacking ? -1 : i, alpha, material: { albedo: pose, blend: 'normal', tint } })
      // A shield remains in the formation until the enemy has struck.
      if (!dragon) {
        const blocking = enemy && !!c?.before.guarding[i] && (c.before.intent.target < 0 || c.before.intent.target === i)
        const guarding = move === 'guard' && target === i
        const held = s.guarding[i] || (blocking && impact < 20)
        const appear = guarding || (blocking && impact >= -10 && impact < 20)
        const scale = (held && !appear ? 47 : 78 + 22*thump*strength) * depth / textures.get('icon-shield')!.width
        set('ward'+i, {
          visible: (held || guarding) && !down && !g.ended,
          x: body.x - body.width*.35, y: body.y - body.height*.47,
          scaleX: scale, scaleY: scale, alpha: appear ? .98 : .86
        })
      }
      const shade = dragon ? 455 : i === 0 ? 205 : 145
      set('shade'+i,{ x: body.x + (dragon ? 53 : 0), y: y[i]-(dragon ? 22 : 8), alpha: alpha*.95, scaleX: shade*depth/256, scaleY: (dragon ? 74 : 38)*depth/256 })
    }
    const leader = bodies[acting]
    if (leader) set('light', { x: leader.x, y: y[acting]-6, scaleX: (.98 + .03*Math.sin(now*3))*depth, scaleY: .21*depth, alpha:.9, visible:true })
    else set('light', { visible:false })
    renderer.submit(commands)
    commands.length = 0
    paint(ctx, g, bodies)
  }

  return { resize, draw, renderer }
}
