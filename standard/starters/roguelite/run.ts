import {
  angle, blessings, center, clamp, constrain, distance, dt, enemies, hero, move, offers,
  rooms, stats, theme, tuning, twist,
  type Blessing, type Cue, type Foe, type GameEvent, type Input, type Kind,
  type Mode, type Point, type Shot,
} from './rules.ts'
import { act, separate } from './foes.ts'

const entrances = [
  [330, 271], [920, 252], [1010, 504], [267, 515],
  [647, 204], [158, 369], [1117, 344], [640, 577],
] as const
const dashSeconds = 0.2
const alive = (e: Foe) => e.hp > 0
const flying = (b: Shot) => b.life > 0

/** A run has no DOM, audio, wall clock or renderer. Call tick once per 60 Hz step. */
export class Run {
  random: () => number
  mode: Mode = 'fight'
  age = 0
  started = false
  time = 0
  freeze = 0
  slow = 0
  slowTick = false
  reflectedDash = -1
  dashReturns = 0
  spirit = { ...center }
  stage = 0
  wave = 0
  spawned = 0
  defeated = 0
  kills = 0
  cause: Kind | undefined
  reflections = 0
  raging = false
  nextWave = 0
  picks: Blessing[] = []
  seen: Blessing[] = []
  cards: Blessing[] = []
  chosen = -1
  kit = stats([])
  events: GameEvent[] = []
  foes: Foe[] = []
  shots: Shot[] = []
  drops: Point[] = []
  p = {
    ...center, hp: hero.hearts, face: 1, portraitFace: 1, moving: false, inv: 0, hurt: 0,
    fire: 0, shots: 0, hits: 0, ward: 0,
    dash: 0, dashDir: 0, dashCount: 0, cooldown: 0,
  }
  cub = { ...center, fire: 0 }

  constructor(random: () => number) {
    this.random = random
    this.enter()
  }

  get final() { return this.stage === rooms.length }
  get resultVisible() { return this.mode === 'win' ? this.age >= 1.42 : this.mode === 'loss' && this.age >= 0.45 }
  get location() { return rooms[this.stage] ?? theme.finale }
  get cleared() { return this.stage + Number(this.mode === 'clear' || this.mode === 'choose' || this.mode === 'travel') }
  get total() { return rooms[this.stage]?.waves.reduce((n, wave) => n + wave.length, 0) ?? 1 }

  emit(cue: Cue, p: Point & { id?: number, size?: number }, value = 0, dir = 0) {
    this.events.push({ cue, x: p.x, y: p.y, value, dir, source: p.id, size: p.size })
  }

  setMode(mode: Mode) {
    this.mode = mode
    this.age = 0
  }

  enter() {
    this.setMode('fight')
    this.spawned = this.defeated = this.wave = this.nextWave = 0
    this.slow = this.freeze = 0
    this.shots.length = this.drops.length = this.foes.length = 0
    const p = this.p
    p.x = center.x
    p.y = this.final ? 520 : center.y
    p.inv = p.hurt = p.cooldown = p.dash = p.fire = p.ward = 0
    p.moving = false
    this.cub.x = p.x - 56
    this.cub.y = p.y
    this.spawn()
    if (this.final) this.emit('guard', this.foes[0]!)
  }

  spawn() {
    const wave = rooms[this.stage]?.waves[this.wave] ?? ['shogun']
    const initial = this.wave === 0 && this.stage === 0
    const spots = [...entrances]
    if (!initial) {
      // Spawn later packs on the periphery, away from the player.
      for (let i = spots.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1))
        ;[spots[j], spots[i]] = [spots[i]!, spots[j]!]
      }
      const near = ([x, y]: readonly number[]) => Number(distance(this.p, { x: x!, y: y! }) < 310)
      spots.sort((a, b) => near(a) - near(b))
    }
    wave.forEach((key, i) => {
      const kind = key as Kind
      const { hp, size } = enemies[kind]
      const max = Math.max(1, Math.round(hp * tuning.enemyHealth))
      const [x, y] = this.final ? [center.x, 268] : spots[i % spots.length]!
      const delay = initial ? 0.5 + i * 0.18 : 0.48 + i * 0.07
      const e: Foe = {
        x, y, id: ++this.spawned, kind, size, hp: max, max, face: x < this.p.x ? 1 : -1,
        state: initial ? 'move' : 'arrive', time: delay, duration: delay,
        attack: 'rush', turn: 0, aim: 0, target: { x, y }, radius: 0,
        flash: 0, freeze: 0, push: 0, pushAngle: 0, striding: false, lastDash: -1,
      }
      this.foes.push(e)
      if (!initial) this.emit('spawn', e)
    })
    this.wave++
    this.nextWave = 0
  }

  choose(i: number) {
    const id = this.cards[i]
    if (this.mode !== 'choose' || !id || this.age < 0.16) return
    this.chosen = i
    this.picks.push(id)
    this.kit = stats(this.picks)
    if (id === 'peach') this.p.hp = this.kit.hearts
    this.setMode('travel')
    this.emit('choose', center)
  }

  finishRoom() {
    this.shots.length = 0
    this.p.moving = false
    this.p.dash = 0
    this.p.hurt = 0
    if (this.final) {
      this.setMode('win')
      this.emit('win', this.spirit)
    } else {
      this.setMode('clear')
      this.emit('clear', this.p)
      this.heal(tuning.restorePerRoom)
      this.cards = offers(this.seen, this.picks, this.random)
      this.seen.push(...this.cards)
      this.chosen = -1
    }
  }

  tick(input: Input) {
    this.age += dt
    if (this.mode !== 'fight') {
      if (this.mode === 'travel' && this.age >= 0.52) {
        this.stage++
        this.enter()
      } else if (this.mode === 'clear') {
        this.collect(true)
        if (this.age >= 0.78) this.setMode('choose')
      }
      return
    }
    if (!this.started) {
      if (!(input.x || input.y || input.dash)) return
      this.started = true
      this.age = 0
    }
    this.time += dt
    if (this.slow > 0) {
      this.slow -= dt
      this.slowTick = !this.slowTick
      if (this.slowTick) return
    }
    if (this.freeze > 0) {
      this.freeze -= dt
      return
    }

    this.player(input)
    for (const e of this.foes) {
      if (alive(e)) act(this, e)
      if (this.mode !== 'fight') return
    }
    separate(this.foes)
    for (const shot of this.shots) {
      // The final blow clears the enemy's fire, even on a simultaneous impact.
      if (this.defeated === this.total) break
      this.projectile(shot)
      if (this.mode !== 'fight') return
    }
    this.collect(false)
    if (this.shots.some(s => !flying(s))) this.shots = this.shots.filter(flying)
    if (this.foes.some(e => !alive(e))) this.foes = this.foes.filter(alive)
    if (!this.foes.length && this.spawned === this.total) this.finishRoom()
    else if (this.spawned < this.total && this.foes.length <= 1) {
      this.nextWave += dt
      if (this.nextWave >= (this.foes.length ? 1.4 : 0.35)) this.spawn()
    }
  }

  nearest(p: Point) {
    let best: Foe | undefined
    let dist = Infinity
    for (const e of this.foes) {
      if (!alive(e) || e.state === 'arrive') continue
      const d = distance(p, e)
      if (d < dist) { best = e; dist = d }
    }
    return best
  }

  player(input: Input) {
    const p = this.p
    p.inv = Math.max(0, p.inv - dt)
    p.hurt = Math.max(0, p.hurt - dt)
    p.ward = Math.max(0, p.ward - dt)
    p.fire = Math.max(0, p.fire - dt)
    p.cooldown = Math.max(0, p.cooldown - dt)
    const length = Math.hypot(input.x, input.y)
    p.moving = length > 0
    if (input.dash && !p.cooldown && !p.dash) {
      const target = this.nearest(p)
      p.dashDir = length ? Math.atan2(input.y, input.x)
        : target ? angle(p, target) : p.face > 0 ? 0 : Math.PI
      p.cooldown = this.kit.dashCooldown
      p.dash = dashSeconds
      p.dashCount++
      p.inv = Math.max(p.inv, 0.32)
      this.emit('dash', p, 0, p.dashDir)
    }
    if (p.dash > 0) {
      p.face = Math.cos(p.dashDir) > 0 ? 1 : -1
      p.portraitFace = Math.sin(p.dashDir) > 0 ? -1 : 1
      move(p, p.dashDir, hero.dashLength * dt / dashSeconds)
      constrain(p)
      p.dash = Math.max(0, p.dash - dt - 1e-8)
      for (const e of this.foes) {
        if (!alive(e) || e.state === 'arrive' || e.lastDash === p.dashCount) continue
        if (distance(p, e) < e.size * 0.32 + 43) {
          e.lastDash = p.dashCount
          this.hit(e, this.kit.dashDamage, p.dashDir, true)
        }
      }
      if (!p.dash && this.kit.freeze) {
        const frost = blessings.frost
        this.emit('frost', p, frost.radius)
        for (const e of this.foes) {
          if (!alive(e) || e.state === 'arrive' || distance(p, e) > frost.radius + e.size * 0.25) continue
          e.freeze = frost.seconds
          this.hit(e, frost.damage, angle(p, e))
        }
      }
    } else if (length) {
      const k = dt * hero.speed / Math.max(1, length)
      p.x += k * input.x
      p.y += k * input.y
      constrain(p)
      if (input.x) p.face = Math.sign(input.x)
      if (input.y) p.portraitFace = -Math.sign(input.y)
    }
    const target = this.nearest(p)
    if (target && p.fire <= 0 && !p.dash) {
      const dir = angle(p, target)
      if (!input.x) p.face = target.x > p.x ? 1 : -1
      if (!input.y) p.portraitFace = target.y > p.y ? -1 : 1
      p.shots++
      p.fire = this.kit.interval
      const twin = this.kit.double && p.shots % blessings.twin.every === 0
      this.shoot(p, dir + (twin ? 0.43 : 0))
      if (twin) this.shoot(p, dir - 0.43)
      this.emit('fire', p, 0, dir)
    }
    if (this.kit.companion) {
      const pet = this.cub
      pet.x += (p.x - 55 * p.face - pet.x) * 0.1
      pet.y += (p.y + 24 - pet.y) * 0.1
      pet.fire -= dt
      if (target && pet.fire <= 0) {
        this.shoot(pet, angle(pet, target), true)
        pet.fire = blessings.cub.interval
      }
    }
  }

  shoot(from: Point, dir: number, cub = false) {
    this.shots.push({ x: from.x, y: from.y, dir, kind: cub ? 'cub' : 'fire',
      speed: hero.boltSpeed, source: 'imp', life: 3, damage: hero.damage })
  }

  projectile(b: Shot) {
    b.life -= dt
    const p = this.p
    if (b.kind === 'enemy') {
      move(b, b.dir, b.speed * dt)
      const d = distance(b, p)
      if (twist.reflect && p.dash && d <= twist.reflectRadius) {
        this.reflections++
        b.kind = 'return'
        b.damage = twist.reflectDamage
        b.speed = hero.boltSpeed
        b.life = 3
        b.dir = angle(b, this.nearest(b) ?? p) + 0.22
        if (this.reflectedDash !== p.dashCount) {
          this.reflectedDash = p.dashCount
          this.dashReturns = 0
          this.slow = twist.slowSeconds
        }
        this.emit('reflect', p, ++this.dashReturns)
      } else if (d <= 23) {
        b.life = 0
        this.hurt(b.source, b.dir)
      } else if (b.x < 45 || b.x > 1235 || b.y < 117 || b.y > 666) b.life = 0
      return
    }
    const target = this.nearest(b)
    if (!target) { b.life = 0; return }
    const diff = angle(b, target) - b.dir
    b.dir += clamp(Math.atan2(Math.sin(diff), Math.cos(diff)), -0.25, 0.25)
    move(b, b.dir, b.speed * dt)
    if (distance(b, target) > 10 + target.size * 0.34) return
    b.life = 0
    const critical = b.kind === 'fire' && this.kit.lightning && ++p.hits % blessings.bolt.every === 0
    this.hit(target, critical ? b.damage * blessings.bolt.multiplier : b.damage, b.dir, critical || b.kind === 'return')
  }

  hit(e: Foe, damage: number, dir: number, big = false) {
    e.hp = Math.max(0, e.hp - damage)
    e.flash = 0.12
    e.pushAngle = dir
    if (e.kind !== 'shogun' && e.state === 'move') e.push = big ? 270 : 99
    this.emit(big ? 'critical' : 'strike', e, damage, dir)
    if (big) this.freeze = 0.028
    if (!alive(e)) {
      this.kills++
      this.defeated++
      this.emit('fall', e, e.size)
      if (e.kind === 'shogun') {
        this.spirit = { x: e.x, y: e.y }
        this.emit('release', e)
      } else if (tuning.heartEvery > 0 && this.kills % tuning.heartEvery === 0) {
        this.drops.push({ x: e.x, y: e.y })
      }
      this.freeze = 0.045
    }
  }

  hurt(source: Kind, dir: number) {
    const p = this.p
    if (p.inv > 0) return
    if (this.kit.ward && !p.ward) {
      p.ward = blessings.moon.seconds
      p.inv = 0.8
      this.emit('block', p)
      return
    }
    p.hp--
    p.inv = hero.invulnerableSeconds
    p.hurt = 0.24
    move(p, dir, 23)
    constrain(p)
    this.freeze = 0.068
    this.emit('ouch', p, 1, dir)
    if (p.hp <= 0) {
      this.cause = source
      this.setMode('loss')
      this.emit('loss', p)
    }
  }

  heal(amount: number) {
    const before = this.p.hp
    this.p.hp = Math.min(before + amount, this.kit.hearts)
    if (this.p.hp > before) this.emit('heal', this.p, this.p.hp - before)
  }

  collect(all: boolean) {
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const h = this.drops[i]!
      const d = distance(h, this.p)
      if (all || (d < 122 && this.p.hp < this.kit.hearts)) {
        move(h, angle(h, this.p), Math.min(d, (all ? 1800 : 505) * dt))
        if (d < 32) {
          this.drops.splice(i, 1)
          this.heal(1)
        }
      }
    }
  }
}
