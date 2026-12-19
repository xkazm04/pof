import { newRun, type Adventure, type Place, type Run } from './adventure.ts'
import { names, rules } from './theme.ts'

export interface Point { x: number, y: number }
type Checkpoint = Run & { position?: Point, facing?: number }
export interface Site extends Point {
  id: Place
  label: string
  approach: Point
  height: number
  width: number
}

export const START = { x: 377, y: 534 }
export const BELL = { x: 1110, y: 126 }
export const WARDEN = { x: 955, y: 416 }
export const ARENA = { hero: { x: 551, y: 461 }, warden: { x: 751, y: 461 } }
export const dist = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)
export const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x))

const sites: Site[] = [
  { id: 'elder', x: 206, y: 403, label: names.elder, height: 104, width: 100, approach: { x: 297, y: 424 } },
  { id: 'grave', x: 494, y: 381, label: 'Memorial', height: 108, width: 114, approach: { x: 477, y: 457 } },
  { id: 'chest', x: 750, y: 562, label: 'Supplies', height: 78, width: 105, approach: { x: 658, y: 501 } },
  { id: 'warden', ...WARDEN, label: names.warden, height: 143, width: 118, approach: { x: 843, y: 421 } },
  { id: 'bell', x: BELL.x, y: 312, label: names.bell, height: 250, width: 175, approach: { x: 1085, y: 353 } },
]
export const passed: Site = { ...sites[3], x: 966, y: 374, approach: { x: 865, y: 401 } }
const afterPass = sites.map(s => s.id === 'warden' ? passed : s)
const afterDuel = sites.filter(s => s.id !== 'warden')

// Feet collide with low elliptical footprints. The taller parts sort by depth.
const obstacles = [
  [206, 403, 63, 35], [494, 381, 76, 35], [750, 562, 74, 44],
  [111, 492, 89, 46], [1160, 540, 95, 48], [292, 637, 94, 60],
  [610, 612, 49, 28],
]
const before = [...obstacles, [WARDEN.x, WARDEN.y, 72, 39]]
const after = [...obstacles, [passed.x, passed.y, 72, 39]]

export function nearestSite(p: Point, list: Site[]) {
  return list.reduce((best, item) => dist(p, item) < dist(p, best) ? item : best)
}

export class Courtyard {
  hero = { ...START }
  facing = 1
  moving = false
  path: Point[] = []
  destination?: Place
  selection?: Place
  game: Adventure

  constructor(game: Adventure) { this.game = game }

  checkpoint(): Checkpoint {
    return { ...this.game.run, position: { ...this.hero }, facing: this.facing }
  }

  /** Saves carry facts, not derived stats. The current theme supplies the rules. */
  restore(data: unknown = newRun()) {
    if (!data || typeof data !== 'object') return false
    const { position, facing, ...run } = data as Checkpoint
    const defaults = newRun()
    for (const key of Object.keys(defaults) as (keyof Run)[]) {
      if (typeof run[key] !== typeof defaults[key]) return false
    }
    if (!['none', 'pin', 'blade'].includes(run.kit) || !['none', 'voice', 'proof', 'duel'].includes(run.route) ||
      !Number.isSafeInteger(run.hp) || run.hp < 1 || !Number.isSafeInteger(run.tonics) || run.tonics < 0) return false
    this.stop()
    this.game.restore({ ...run, hp: Math.min(rules.maxHp, run.hp), secondToll: false })
    this.facing = facing === -1 ? -1 : 1
    this.hero = position && Number.isFinite(position.x) && Number.isFinite(position.y) &&
      this.walkable(position.x, position.y) ? { ...position } : { ...START }
    return true
  }

  get sites() {
    return !this.game.passed ? sites : this.game.run.route === 'duel' ? afterDuel : afterPass
  }

  get target() {
    const active = this.selection ?? this.destination
    return this.sites.find(s => s.id === active) ?? nearestSite(this.hero, this.sites)
  }

  stop() {
    this.path = []
    this.destination = this.selection = undefined
    this.moving = false
  }

  cycle(direction = 1) {
    const list = this.sites
    const next = list[(list.indexOf(this.target) + direction + list.length) % list.length]
    this.stop()
    this.selection = next.id
  }

  private get footprints() {
    return !this.game.passed ? before : this.game.run.route === 'duel' ? obstacles : after
  }

  walkable(x: number, y: number) {
    if (x < 154 || x > 1155 || y > 605 || y < (this.game.passed && x >= 1024 ? 347 : 378)) return false
    // Neither corner behind a character connects to the paving.
    if (x <= sites[0].x && y <= sites[0].y) return false
    if (!this.game.passed && ((x > 981 && y < 475) || (x >= WARDEN.x && y < WARDEN.y))) return false
    for (const [cx, cy, rx, ry] of this.footprints) {
      if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1) return false
    }
    return true
  }

  private clear(a: Point, b: Point) {
    // Both endpoints are legal. Test where the segment crosses the corner
    // of the steps, then the closest point on the line to each footprint.
    const edge = this.game.passed ? 1024 : 981
    const onSteps = (x: number) => this.game.passed ? x >= edge : x > edge
    if (onSteps(a.x) !== onSteps(b.x)) {
      const y = a.y + (b.y - a.y) * (edge - a.x) / (b.x - a.x)
      if (y < (this.game.passed ? 378 : 475)) return false
    }
    for (const [cx, cy, rx, ry] of this.footprints) {
      const px = (a.x-cx)/rx, py = (a.y-cy)/ry
      const dx = (b.x-a.x)/rx, dy = (b.y-a.y)/ry
      const t = clamp(-(px*dx + py*dy) / (dx*dx + dy*dy || 1), 0, 1)
      if ((px+t*dx) ** 2 + (py+t*dy) ** 2 < 1) return false
    }
    return true
  }

  /** A small visibility graph, visited only on a click that runs into a prop. */
  private route(end: Point) {
    if (this.clear(this.hero, end)) return [end]
    const points = [this.hero, end]
    for (let x = 170; x <= 1150; x += 56) {
      for (let y = 386; y <= 604; y += 42) {
        if (this.walkable(x, y)) points.push({ x, y })
      }
    }
    const cost = points.map(() => Infinity)
    const previous: number[] = []
    const visited = new Set<number>()
    cost[0] = 0
    while (true) {
      let best = -1
      let min = Infinity
      for (let i = 0; i < points.length; i++) {
        const estimate = cost[i] + dist(points[i], end)
        if (!visited.has(i) && estimate < min) { min = estimate; best = i }
      }
      if (best < 0) return []
      if (best === 1) break
      visited.add(best)
      for (let i = 1; i < points.length; i++) {
        if (visited.has(i)) continue
        const score = cost[best] + dist(points[best], points[i])
        if (score < cost[i] && this.clear(points[best], points[i])) {
          cost[i] = score
          previous[i] = best
        }
      }
    }
    const path: Point[] = []
    for (let i = 1; i; i = previous[i]) path.unshift(points[i])
    return path
  }

  go(id: Place) {
    const place = id === 'bell' && !this.game.passed ? 'warden' : id
    const site = this.sites.find(s => s.id === place)
    if (!site) return
    this.stop()
    // Leave room for the warden to step aside, even if approached from behind.
    const blocking = place === 'warden' && !this.game.passed && this.hero.x > passed.x - 72 && this.hero.y < passed.y + 39
    const inReach = place === 'bell' ? dist(site.approach, this.hero) < 2 :
      !blocking && dist(site, this.hero) < 121 && Math.abs(site.y - this.hero.y) <= 94
    if (inReach) {
      this.facing = this.hero.x < site.x ? 1 : -1
      this.game.visit(place)
      return
    }
    this.path = this.route(site.approach)
    if (this.path.length) this.destination = place
  }

  click(p: Point) {
    if (p.x >= 1009 && p.x <= 1212 && p.y >= 305 && p.y <= 392) return this.go('bell')
    if (p.y < 378 || p.y > 635) return
    this.stop()
    if (!this.game.passed && p.x >= 970 && p.y < 475) return this.go('warden')
    const point = { x: clamp(p.x, 154, 1155), y: clamp(p.y, 378, 605) }
    if (!this.walkable(point.x, point.y)) {
      // Project a tap on scenery to the nearest strip of walkable paving.
      for (let radius = 6; radius < 126; radius += 6) {
        for (let i = 0; i < 16; i++) {
          const x = point.x + radius * Math.cos(i * Math.PI / 8)
          const y = point.y + radius * Math.sin(i * Math.PI / 8)
          if (this.walkable(x, y)) { this.path = this.route({ x, y }); return }
        }
      }
      return
    }
    this.path = this.route(point)
  }

  tick(dx: number, dy: number) {
    this.moving = false
    if (this.game.page !== 'map') return
    const step = rules.walkSpeed / 60
    const p = this.hero
    if (dx || dy) {
      this.stop()
      if (dx) this.facing = Math.sign(dx)
      const length = Math.hypot(dx, dy)
      const x = p.x + step * dx / length, y = p.y + step * dy / length
      if (dx && this.walkable(x, p.y)) { p.x = x; this.moving = true }
      if (dy && this.walkable(p.x, y)) { p.y = y; this.moving = true }
    } else if (this.path.length) {
      const next = this.path[0]
      const d = dist(p, next)
      if (Math.abs(next.x - p.x) > 1) this.facing = Math.sign(next.x - p.x)
      if (d > step) {
        p.x += (next.x - p.x) * step / d
        p.y += (next.y - p.y) * step / d
        this.moving = true
      } else {
        Object.assign(p, this.path.shift())
        if (!this.path.length && this.destination) {
          const site = this.sites.find(s => s.id === this.destination)!
          this.stop()
          this.facing = site.x > p.x ? 1 : -1
          this.game.visit(site.id)
        }
      }
    }
  }
}
