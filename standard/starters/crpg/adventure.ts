import { goal, line, rules, twist } from './theme.ts'

export type Place = 'elder' | 'grave' | 'chest' | 'warden' | 'bell'
export type Page = Place | 'map' | 'clue' | 'secret' | 'name' | 'appeal' | 'pass' |
  'combat' | 'yield' | 'ringing' | 'won' | 'lost'
export type Icon = 'sword' | 'shield' | 'tonic' | 'book' | 'bell' | 'pin' | 'letter' |
  'herbs' | 'quill' | 'spirit' | 'heart' | 'bag'
export type Move = 'slash' | 'guard' | 'heavy' | 'heal'
export const SECOND_TOLL = 1.14 // seconds from the first pull
export type Cue =
  | { kind: 'reward', icon: Icon, text: string }
  | { kind: 'combat', move: Move | 'swing' | 'hurt' | 'counter' | 'rest', amount: number }
  | { kind: 'start' | 'ring' | 'pass' | 'fall' | 'win' | 'lose' | 'page' }

export function newRun() {
  return {
    hp: rules.maxHp, tonics: rules.startTonics, kit: 'none' as 'none' | 'pin' | 'blade',
    metElder: false, clue: false, secret: false, inscription: false, metGuard: false,
    route: 'none' as 'none' | 'proof' | 'voice' | 'duel', secondToll: false,
  }
}
export type Run = ReturnType<typeof newRun>

function newDuel() {
  return { hp: rules.wardenHp, round: 1, ap: 2, shield: 0 }
}

type Beat = 'player' | 'windup' | 'impact' | 'nextRound' | 'victory' | 'defeat' | 'ending'

/** One encounter. All inputs, including taps, go through the same decisions. */
export class Adventure {
  run = newRun()
  duel = newDuel()
  page: Page = 'map'
  beat: Beat = 'player'
  delay = 0
  revision = 0
  signal: (event: Cue) => void = () => {}

  get voice() {
    return rules.voice + (this.run.clue ? rules.elderBonus : 0) +
      (this.run.inscription ? rules.graveBonus : 0) + (this.run.kit === 'pin' ? rules.pinBonus : 0)
  }
  get steel() { return rules.steel + (this.run.kit === 'blade' ? rules.bladeBonus : 0) }
  get passed() { return this.run.route !== 'none' }
  get proof() { return this.run.inscription && this.run.kit === 'pin' }
  get persuasive() { return this.voice >= rules.voiceCheck }
  get intent() { return rules.intents[(this.duel.round - 1) % rules.intents.length] }
  get incoming() { return Math.max(0, this.intent.damage - this.duel.shield) }
  get canCall() { return twist.enabled && (!twist.needsElder || this.run.secret) }
  get ended() { return this.page === 'won' || this.page === 'lost' }
  get objective() {
    if (this.passed) return line(goal.open)
    if (this.run.metGuard) return line(this.proof || this.persuasive ? goal.ready : goal.seek)
    return line(goal.start)
  }

  restore(data: Run = newRun()) {
    this.run = { ...data }
    this.duel = newDuel()
    this.show('map')
  }

  show(page: Page) {
    this.page = page
    this.beat = 'player'
    this.delay = 0
    this.revision++
    if (page !== 'map') this.signal({ kind: 'page' })
  }

  visit(place: Place) {
    if (this.page !== 'map') return
    if (place === 'bell' && !this.passed) place = 'warden'
    if (place === 'warden') this.run.metGuard = true
    if (place === 'elder') this.run.metElder = true
    this.show(place)
  }

  leave() {
    if (!this.ended && this.page !== 'combat' && this.page !== 'ringing') this.show('map')
  }

  reward(icon: Icon, text: string) {
    this.signal({ kind: 'reward', icon, text: line(text) })
  }

  equip(kit: 'pin' | 'blade') {
    if (this.run.kit !== 'none') return
    this.run.kit = kit
    this.run.tonics += rules.chestTonics
    this.leave()
    const loot = kit === 'pin' ? '{pin}  ·  +' + rules.pinBonus + ' Voice' : '+' + rules.bladeBonus + ' Steel'
    const potions = rules.chestTonics > 1 ? ' tonics' : ' tonic'
    this.reward(kit === 'pin' ? 'pin' : 'sword', loot + (rules.chestTonics ? '  ·  +' + rules.chestTonics + potions : ''))
  }

  permit(route: 'proof' | 'voice') {
    this.run.route = route
    this.show('pass')
    this.signal({ kind: 'pass' })
  }

  beginDuel() {
    this.duel = newDuel()
    this.show('combat')
    this.signal({ kind: 'start' })
  }

  ring(twice: boolean) {
    this.run.secondToll = twice
    this.show('ringing')
    this.schedule('ending', twice ? 200 : 134)
    this.signal({ kind: 'ring' })
  }

  get moves() {
    const { hp, tonics } = this.run
    return [
      { id: 'slash', title: 'Strike', icon: 'sword', cost: 1, detail: this.steel + ' damage' },
      { id: 'guard', title: 'Parry', icon: 'shield', cost: 1, detail: 'Block ' + rules.block },
      { id: 'heavy', title: 'Lunge', icon: 'sword', cost: 2, detail: (this.steel * 2 + rules.heavyBonus) + ' damage' },
      { id: 'heal', title: 'Tonic', icon: 'tonic', cost: 1,
        detail: !tonics ? this.run.kit === 'none' && rules.chestTonics ? 'Find in chest' : 'None left' :
          tonics + ' left · ' + (hp >= rules.maxHp ? 'Full HP' : '+' + Math.min(rules.maxHp - hp, rules.heal) + ' HP'),
        locked: !tonics || hp >= rules.maxHp },
    ] as const
  }

  /** AP is spent on commitment. The reply happens only after the wind-up. */
  perform(move: Move) {
    const action = this.moves.find(item => item.id === move)!
    if (this.page !== 'combat' || this.delay > 0 || action.cost > this.duel.ap || ('locked' in action && action.locked)) return
    this.duel.ap -= action.cost
    let amount = 0
    if (move === 'heal') {
      this.run.tonics--
      amount = Math.min(rules.heal, rules.maxHp - this.run.hp)
      this.run.hp += amount
    } else if (move === 'guard') {
      amount = rules.block
      this.duel.shield += amount
    } else {
      amount = move === 'heavy' ? this.steel * 2 + rules.heavyBonus : this.steel
      this.duel.hp = Math.max(0, this.duel.hp - amount)
    }
    this.signal({ kind: 'combat', move, amount })
    if (!this.duel.hp) this.schedule('victory', 38)
    else this.schedule(this.duel.ap > 0 ? 'player' : 'windup', 22)
  }

  private schedule(beat: Beat, frames: number) {
    this.beat = beat
    this.delay = frames
    this.revision++
  }

  tick() {
    if (!this.delay || --this.delay > 0) return
    switch (this.beat) {
      case 'player':
        this.revision++
        break
      case 'windup':
        if (this.intent.damage) this.signal({ kind: 'combat', move: 'swing', amount: this.intent.damage })
        this.schedule('impact', this.intent.damage ? 32 : 12)
        break
      case 'impact': {
        const damage = this.incoming
        this.run.hp = Math.max(0, this.run.hp - damage)
        if (!damage && this.intent.damage) {
          this.duel.hp = Math.max(0, this.duel.hp - rules.counter)
          this.signal({ kind: 'combat', move: 'counter', amount: rules.counter })
        } else {
          this.signal({ kind: 'combat', move: damage ? 'hurt' : 'rest', amount: damage })
        }
        const result = !this.run.hp ? 'defeat' : !this.duel.hp ? 'victory' : 'nextRound'
        this.schedule(result, result === 'nextRound' ? 23 : 42)
        break
      }
      case 'nextRound':
        this.duel.round++
        this.duel.shield = 0
        this.duel.ap = 2
        this.schedule('player', 0)
        break
      case 'victory':
        this.run.route = 'duel'
        this.show('yield')
        this.signal({ kind: 'fall' })
        break
      case 'defeat':
        this.show('lost')
        this.signal({ kind: 'lose' })
        break
      case 'ending':
        this.show('won')
        this.signal({ kind: 'win' })
    }
  }
}
