import { drawInt, createRng } from '@pof-std/engine-core'
import { chooseOnWalk, follow, hereOf, historyOf, offered, startWalk, type Walk } from '@pof-std/story-engine'
import { helps, type Help } from './adventure.ts'
import type { Adventure } from './story.ts'
import type { Place } from './theme.ts'

export type Throw = {
  place: Place
  index: number
  action: string
  value: number
  bonus: number
  target: number
  ok: boolean
  reroll: boolean
  text: string
  reward: string[]
}

// The two extreme faces are special, even after changing the difficulty.
// Use the same threshold for the displayed chance and the actual check.
export function need(target: number, bonus: number) {
  return Math.min(20, Math.max(2, target - bonus))
}

export class Run {
  adventure: Adventure
  walk: Walk
  rng: ReturnType<typeof createRng>
  rolls: Throw[] = []

  constructor(adventure: Adventure, seed: number) {
    this.adventure = adventure
    this.rng = createRng(seed)
    this.walk = startWalk(adventure.game)!
  }

  get flags() { return hereOf(this.walk)!.flags }
  get location() {
    const id = hereOf(this.walk)!.screen
    return this.adventure.game.screens.find(s => s.id === id)!
  }
  get last() { return this.rolls.at(-1) }
  get phase() {
    if (this.location.ending) return 'end'
    const via = hereOf(this.walk)!.via
    return via && 'choice' in via && via.roll ? 'result' : 'choose'
  }
  get place(): Place {
    return this.location.ending ? this.last!.place : this.location.locationId as Place
  }
  get chapter() { return this.adventure.chapters[this.place] }
  get options() { return offered(this.location, this.flags) }
  get canReroll() { return this.options.some(c => c.id === 'reroll') }
  get hearts() { return Number(this.flags.hearts) }
  get luck() { return Number(this.flags.luck) }

  // Use the same move data for the journal and the check. Changing an
  // ally's beneficiary will also change the promise shown when it's earned.
  get collection() {
    const { chapters, theme } = this.adventure
    return Object.values(chapters).flatMap(ch => ch.moves.flatMap((move, i) =>
      (move.aid ?? []).filter(id => this.flags[id]).map((id: Help) => ({
        id, label: helps[id], name: theme.party[i].name,
        bonus: theme.tuning.assist, title: ch.title,
      }))))
  }

  get narration() {
    const { walk } = this
    const history = historyOf(this.adventure.game, { walk, line: this.location.lines.length, future: [] })
    return history.flatMap(h => h.kind === 'line' && h.step === walk.length - 1 ? [h.text] : []).join(' ')
  }

  inspect(index: number) {
    const hero = this.adventure.theme.party[index]
    const move = this.chapter.moves[index]
    const choice = this.options[index]
    const target = choice.check!.target
    const bonus = Number(this.flags[hero.id])
    const helper = move.aid?.find(a => this.flags[a])
    const aid = helper ? this.adventure.theme.tuning.assist : 0
    const tired = hero.bonus + aid - bonus
    const chance = (21 - need(target, bonus)) * 5
    const full = this.hearts === this.adventure.theme.tuning.hearts
    const stake = this.adventure.theme.words(full && move.fullStake ? move.fullStake : move.stake)
    return { hero, choice, stake, bonus, chance, target, helper, tired }
  }

  roll(selected: number): Throw {
    const { game } = this.adventure
    const reroll = this.phase === 'result'
    const index = reroll ? this.last!.index : selected
    const action = reroll ? this.last!.action : this.options[index].label
    const choice = reroll ? this.options.find(c => c.id === 'reroll')! : this.options[index]
    const { target, stat } = choice.check!
    const bonus = Number(this.flags[stat!])
    const [value, next] = drawInt(this.rng, choice.id, 1, 20)
    const ok = value >= need(target, bonus)
    const place = this.place
    const move = this.chapter.moves[index]
    const before = this.hearts
    this.rng = next
    this.walk = chooseOnWalk(game, this.walk, choice.id, { value, ok })
    const reward: string[] = []
    if (ok) {
      if (move.boon) reward.push(helps[move.boon])
      if (move.luck) reward.push('+1 luck')
      if (this.hearts > before) reward.push('+1 heart')
      if (move.to === 'mill') reward.push('Secret path')
    }
    const result = { place, index, action, value, bonus, target, ok, reroll, reward, text: this.narration }
    this.rolls.push(result)
    return result
  }

  proceed() {
    if (this.phase !== 'result') return
    const { game } = this.adventure
    this.walk = this.last!.ok ? follow(game, this.walk) : chooseOnWalk(game, this.walk, 'accept')
    // Silent routes process defeat and helpers. Report an accidental route
    // cycle to the story author instead of leaving the frame in a loop.
    let remaining = game.screens.length
    while (!this.location.lines.length && this.location.next) {
      const next = follow(game, this.walk)
      if (next === this.walk || --remaining < 0) throw Error('Blocked route at ' + this.location.id)
      this.walk = next
    }
  }
}
