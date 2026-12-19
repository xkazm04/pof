/** One command at a time. No clocks, DOM, animation or random rolls in the rules. */
import type data from './theme.json'

type Tuning = typeof data.tuning
type Variant = {
  id: string
  label: string
  palette?: Partial<typeof data.palette>
  dyes?: Partial<typeof data.dyes>
  twist?: Partial<typeof data.twist>
  tuning?: { [K in keyof Tuning]?: Tuning[K] extends number ? number : Partial<Tuning[K]> }
}
export type Theme = Omit<typeof data, 'variants'> & { variants: Variant[] }
export const party = ['hero', 'mage', 'healer'] as const
export const arts = ['blade', 'star', 'bloom'] as const
export const commands = ['attack', 'special', 'guard'] as const
export type Command = typeof commands[number]
export type Move = Command | 'dragon' | 'chorus'
export type Grade = 'miss' | 'clean' | 'perfect'

export function configure(raw: Theme, id = raw.variant) {
  const preset = raw.variants.find(v => v.id === id)
  const base = raw.tuning, changed = preset?.tuning
  const tuning = {
    ...base, ...changed,
    hero: { ...base.hero, ...changed?.hero },
    mage: { ...base.mage, ...changed?.mage },
    healer: { ...base.healer, ...changed?.healer },
    timing: { ...base.timing, ...changed?.timing }
  }
  const story = (line: string) => line.replaceAll('{hero}', raw.names.hero)
    .replaceAll('{boss}', raw.names.boss).replaceAll('{rounds}', String(tuning.rounds))
  return {
    ...raw,
    variant: preset?.id ?? raw.variant,
    tuning,
    palette: { ...raw.palette, ...preset?.palette },
    dyes: { ...raw.dyes, ...preset?.dyes },
    twist: { ...raw.twist, ...preset?.twist },
    goal: {
      objective: story(raw.goal.objective),
      victory: story(raw.goal.victory),
      defeat: story(raw.goal.defeat),
      timeout: story(raw.goal.timeout)
    }
  }
}

export type Rules = ReturnType<typeof configure>
export type Battle = {
  round: number
  eclipseRound: number
  // 0..2 are the heroes. After the last living hero, the dragon gets a turn.
  actor: number
  hp: number[]
  mp: number[]
  guarding: boolean[]
  seals: boolean[]
  boss: number
  intent: Readonly<ReturnType<typeof forecast>>
  stunned: boolean
  combos: number
  perfects: number
  result: 'victory' | 'defeat' | 'timeout' | null
}

export function start(r: Rules): Battle {
  const t = r.tuning
  const hp = party.map(k => t[k].hp)
  return {
    round: 1, eclipseRound: 0, actor: 0, hp, intent: forecast(r, 1, 0, hp),
    mp: party.map(k => Math.min(t.maxMP, t[k].mp)),
    guarding: party.map(() => false), seals: party.map(() => false),
    boss: t.bossHP, stunned: false, combos: 0, perfects: 0, result: null
  }
}

/** Commit to a target when the round begins, before any revivals or phase changes. */
function forecast(r: Rules, round: number, eclipseRound: number, hp: number[]) {
  const phase = eclipseRound ? r.attacks.eclipse : r.attacks.sunset
  const skill = phase[(round - (eclipseRound || 1)) % phase.length]
  const index = party.findIndex(k => k === skill.target)
  // If the named target has fallen, aim at the first living hero.
  const target = hp[index] > 0 ? index : hp.findIndex(value => value > 0)
  return {
    name: skill.name,
    target: skill.target === 'all' ? -1 : target,
    damage: Math.round(skill.power * r.tuning.bossPower)
  }
}

export function available(r: Rules, s: Battle, move: Move): boolean {
  if (s.result) return false
  if (s.seals.every(Boolean)) return move === 'chorus'
  if (s.actor === party.length) return move === 'dragon'
  return move === 'attack' || move === 'guard' || (move === 'special' && s.mp[s.actor] >= r.tuning.specialCost)
}

function nextRound(r: Rules, s: Battle) {
  if (s.round >= r.tuning.rounds) {
    s.result = 'timeout'
    return
  }
  s.round++
  if (!s.eclipseRound && s.boss <= r.tuning.phaseAt * r.tuning.bossHP) s.eclipseRound = s.round
  s.actor = s.hp.findIndex(hp => hp > 0)
  s.intent = forecast(r, s.round, s.eclipseRound, s.hp)
  s.guarding.fill(false)
  s.stunned = false
}

export function incoming(r: Rules, s: Battle, i: number, grade: Grade = 'miss') {
  const { guardBlock, timing: t } = r.tuning
  const hit = s.intent
  if (s.stunned || (hit.target !== -1 && hit.target !== i) || s.hp[i] <= 0) return 0
  const block = grade === 'perfect' ? t.perfectBlock : grade === 'clean' ? t.goodBlock : 0
  return Math.round(hit.damage * (s.guarding[i] ? 1 - guardBlock : 1) * (1 - block))
}

/** Show the full strike even when the target has less HP left. */
export function power(r: Rules, s: Battle, move: Move, grade: Grade) {
  const t = r.tuning
  if (move === 'chorus') return t.chorusDamage
  if (move === 'dragon') return s.intent.damage
  if (move === 'guard') return 0
  const stats = t[party[s.actor]]
  if (move === 'attack') return stats.attack
  const bonus = grade === 'perfect' ? t.timing.perfectBoost : grade === 'clean' ? t.timing.goodBoost : 1
  return Math.round(stats.special * bonus)
}

/** A miss still lands the entire base special. Timing is always a bonus. */
export function resolve(r: Rules, before: Battle, move: Move, grade: Grade = 'miss'): Battle {
  if (!available(r, before, move)) return before
  const s = { ...before, hp: [...before.hp], mp: [...before.mp], guarding: [...before.guarding], seals: [...before.seals] }
  const i = s.actor
  const t = r.tuning
  if (grade === 'perfect' && (move === 'special' || move === 'dragon')) s.perfects++

  if (move === 'dragon') {
    s.hp = s.hp.map((hp, j) => Math.max(0, hp - incoming(r, before, j, grade)))
    if (s.hp.every(hp => hp === 0)) s.result = 'defeat'
    else nextRound(r, s)
    return s
  }
  const amount = power(r, before, move, grade)
  if (move === 'chorus') {
    s.boss -= amount
    s.combos++
    s.seals.fill(false)
    s.stunned = r.twist.chorusStuns && s.round < t.rounds
  } else {
    if (move === 'special') {
      s.mp[i] -= t.specialCost
      s.seals[i] = true
      if (party[i] === 'healer') {
        s.hp = s.hp.map((hp, j) => hp || r.twist.bloomRevives ? Math.min(hp + amount, t[party[j]].hp) : 0)
      } else s.boss -= amount
    } else {
      s.guarding[i] = move === 'guard'
      s.mp[i] = Math.min(t.maxMP, s.mp[i] + (s.guarding[i] ? t.guardGain : t.attackGain))
      s.boss -= amount
    }
    do { s.actor++ } while (s.actor < party.length && !s.hp[s.actor])
  }
  if (s.boss <= 0) {
    s.boss = 0
    s.result = 'victory'
  } else if (s.actor === party.length && !s.seals.every(Boolean) && (s.stunned || s.round === t.rounds)) {
    // All remaining allies still get to act after the team move.
    nextRound(r, s)
  }
  return s
}
