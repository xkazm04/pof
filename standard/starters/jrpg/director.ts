import { cleanHalfWidth, gradePress } from '@pof-std/engine-core'
import { arts, available, commands, party, resolve, start, type Battle, type Grade, type Move, type Rules } from './battle.ts'

/** Pacing in 60 Hz simulation frames. Only specials and incoming attacks have a timing bonus. */
export type Clip = {
  move: Move | 'eclipse'
  title: string
  before: Battle
  start: number
  impact: number
  end: number
  clean: number
  tapped?: number
  grade: Grade
}
export type Signal = 'select' | 'refuse' | 'begin' | 'bonus' | 'impact' | 'ending' | 'replay' | 'silence'

export class Director {
  rules: Rules
  battle: Battle
  readonly widest: number
  clip?: Clip
  frame = 0
  revision = 0
  cursor = 0
  paused = false
  assist = false
  sound = true
  endAt = 0
  messageUntil = 0
  reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  signal: (kind: Signal) => void = () => {}

  constructor(rules: Rules) {
    this.rules = rules
    this.battle = start(rules)
    const t = rules.tuning.timing
    this.widest = cleanHalfWidth(t, true, t.assistScale)
  }

  get age() { return this.clip ? this.frame - this.clip.start : 0 }
  get ended() { return !!this.battle.result && !this.clip }
  get canTap() { return !!this.clip?.clean && this.clip.tapped === undefined && this.age < this.clip.impact }
  get options() {
    return this.ended ? ['Battle again'] : ['Resume', 'Timing assist  ·  ' + (this.assist ? 'On' : 'Off'), 'Sound  ·  ' + (this.sound ? 'On' : 'Off'), 'Restart battle']
  }

  select(index: number) {
    if (this.cursor === index) return
    this.cursor = index
    this.signal('select')
    this.revision++
  }

  pause() {
    if (this.ended) return
    this.paused = !this.paused
    if (this.paused) this.signal('silence')
    this.cursor = 0
    this.revision++
  }

  confirm(index = this.cursor) {
    if (this.ended || this.paused) {
      if (this.ended && this.frame - this.endAt < 25) return
      if (this.ended || index === 3) {
        this.battle = start(this.rules)
        this.clip = undefined
        this.paused = false
        this.messageUntil = this.cursor = this.endAt = 0
        this.signal('replay')
      } else if (index === 0) this.pause()
      else if (index === 1) {
        this.assist = !this.assist
        if (this.canTap && this.clip) {
          const t = this.rules.tuning.timing
          this.clip.clean = cleanHalfWidth(t, this.assist, t.assistScale)
        }
      } else {
        this.sound = !this.sound
        this.signal(this.sound ? 'select' : 'silence')
      }
      this.revision++
      return
    }
    const move = commands[index]
    if (this.clip || !move) return
    if (available(this.rules, this.battle, move)) this.begin(move)
    else {
      this.signal('refuse')
      this.messageUntil = this.frame + 90
      this.revision++
    }
  }

  private begin(move: Clip['move']) {
    const { names: n, tuning: { timing: t } } = this.rules
    const before = this.battle
    const title = move === 'dragon' ? before.intent.name : move === 'eclipse' ? n.phase :
      move === 'special' ? n[arts[before.actor]] : n[move]
    const timed = move === 'dragon' || move === 'special'
    const clean = timed ? cleanHalfWidth(t, this.assist, t.assistScale) : 0
    // Leave room for the entire bonus window even if assist is enabled mid-cast.
    const hit = t.windup + Math.max(19, this.widest + 1)
    const [impact, end] = timed ? [hit, hit + 52] :
      move === 'chorus' ? [78, 151] : move === 'eclipse' ? [30, 94] : move === 'guard' ? [14, 43] : [21, 54]
    this.clip = { move, title, before, start: this.frame, impact, end, clean, grade: 'miss' }
    this.messageUntil = 0
    this.signal('begin')
    this.revision++
  }

  tap(pressFrame: number) {
    const clip = this.clip
    if (!clip || !this.canTap) return
    const t = this.rules.tuning.timing
    const age = pressFrame - clip.start
    if (age < Math.max(1, Math.min(7, t.windup - clip.clean))) return
    clip.tapped = age
    clip.grade = gradePress(age, t.windup, t, this.assist, t.assistScale)
    if (clip.grade !== 'miss') this.signal('bonus')
    this.revision++
  }

  step() {
    if (this.paused) return
    this.frame++
    if (this.messageUntil === this.frame) this.revision++
    const c = this.clip
    if (!c) return
    if (this.age === c.impact) {
      if (c.move !== 'eclipse') this.battle = resolve(this.rules, c.before, c.move, c.grade)
      this.signal('impact')
      this.revision++
    }
    if (this.age < c.end) return
    this.clip = undefined
    this.cursor = 0
    this.revision++
    if (this.battle.result) {
      this.endAt = this.frame
      this.signal('ending')
    } else if (this.battle.eclipseRound && !c.before.eclipseRound) this.begin('eclipse')
    else if (available(this.rules, this.battle, 'chorus')) this.begin('chorus')
    else if (available(this.rules, this.battle, 'dragon')) this.begin('dragon')
  }

  snapshot() {
    const s = this.battle, c = this.clip
    return {
      phase: this.paused ? 'paused' : this.ended ? s.result : c?.move ?? 'command',
      round: s.round, boss: s.boss, hp: [...s.hp], mp: [...s.mp],
      actor: party[s.actor] ?? 'boss', seals: [...s.seals], combos: s.combos, perfects: s.perfects,
      eclipse: !!s.eclipseRound, intent: s.intent, cursor: this.cursor,
      elapsed: this.age, remaining: c ? c.end - this.age : 0,
      tapIn: this.canTap ? this.rules.tuning.timing.windup - this.age : null, grade: c?.tapped ? c.grade : null,
      name: this.rules.names.hero, maxHP: this.rules.tuning.bossHP, accent: this.rules.palette.accent,
      assist: this.assist, sound: this.sound, frame: this.frame
    }
  }
}
