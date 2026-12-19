/** Run with Node 24, using only local game files. */
import raw from './theme.json' with { type: 'json' }
import { available, configure, incoming, resolve, start, type Battle, type Grade, type Move, type Rules } from './battle.ts'

function check(condition: boolean, what: string) {
  if (!condition) throw new Error(what)
}

const rules = configure(raw)
const initial = start(rules)
const blocked = { ...initial, mp: [0, 0, 0] }
check(resolve(rules, blocked, 'special') === blocked, 'Spending unavailable MP must be refused')
check(resolve(rules, initial, 'dragon') === initial, 'Out-of-turn attack')
const guarded = resolve(rules, initial, 'guard')
check(incoming(rules, guarded, 0) < initial.intent.damage && incoming(rules, guarded, 1) === 0, 'Guard and targeting')
check(guarded.mp[0] <= rules.tuning.maxMP && initial.actor === 0 && !initial.guarding[0], 'Cap and immutability')

const revive = { ...initial, actor: 2, hp: [1, 0, 1], mp: [0, 0, 3] }
check(resolve(rules, revive, 'special').hp[1] > 0, 'Revive a fallen ally')
const noRevive = { ...rules, twist: { ...rules.twist, bloomRevives: false } }
check(resolve(noRevive, revive, 'special').hp[1] === 0, 'Permanent knockouts')
// Lyra is already down when round three starts. Fang Rush should still hit Aria after Bloom.
const down = { ...initial, round: 2, hp: [120, 0, 60], mp: [0, 0, 2], actor: 3, seals: [true, true, true] }
const facingRush = resolve(rules, down, 'chorus')
const recovered = resolve(rules, resolve(rules, facingRush, 'attack'), 'special')
check(facingRush.intent.target === 0 && recovered.intent.target === 0 && recovered.hp[1] > 0, 'Stable target on revival')
check(incoming(rules, recovered, 1) === 0 && incoming(rules, recovered, 0) > 0, 'Damage matches forecast')
const umbra = configure(raw, 'umbra')
check(!umbra.twist.chorusStuns && umbra.tuning.hero.hp === rules.tuning.hero.hp, 'Variant overrides')
const knight = configure({
  ...raw, goal: { ...raw.goal, victory: '{hero} defeated {boss}!' },
  variants: [{ id: 'knight', label: 'Knight', tuning: { hero: { hp: 150 }, timing: { clean: 12 } } }]
}, 'knight')
check(knight.tuning.hero.hp === 150 && knight.tuning.timing.clean === 12 &&
  knight.tuning.timing.windup === raw.tuning.timing.windup && start(knight).mp[0] === initial.mp[0],
  'Preserve MP and timing values when overriding a single nested stat')
check(knight.goal.victory === raw.names.hero + ' defeated ' + raw.names.boss + '!', 'Ending tokens')
const triad = { ...initial, actor: 3, seals: [true, true, true] }
check(resolve(rules, triad, 'chorus').round === 2, 'Chorus cancels attack')
check(resolve(umbra, triad, 'chorus').actor === 3, 'Unstoppable boss')
const early = resolve(rules, { ...triad, actor: 1 }, 'chorus')
check(early.stunned && early.actor === 1 && incoming(rules, early, 0) === 0, 'A mid-round chorus keeps remaining turns')
check(resolve(rules, resolve(rules, early, 'attack'), 'attack').round === 2, 'Skip the stunned attack')
const last = { ...initial, round: rules.tuning.rounds, actor: 2 }
check(resolve(rules, last, 'attack').result === 'timeout', 'Round limit')
check(resolve(rules, { ...last, boss: 1 }, 'attack').result === 'victory', 'Winning on the last move')
const lastBloom = { ...last, boss: 12, seals: [true, true, false], mp: [0, 0, 2] }
const finale = resolve(rules, lastBloom, 'special')
check(available(rules, finale, 'chorus') && resolve(rules, finale, 'chorus').result === 'victory',
  'A team attack after the final command takes priority over timeout')

type Player = (rules: Rules, s: Battle) => Move
const specials: Player = (r, s) => available(r, s, 'special') ? 'special' : 'attack'
const tactical: Player = (r, s) =>
  (s.round === 3 && s.actor === 1) || (s.round === 6 && s.actor === 2) ? 'guard' : specials(r, s)

function play(r: Rules, choose: Player, grade: Grade) {
  let s = start(r)
  for (let n = 0; !s.result && n < r.tuning.rounds * 5; n++) {
    const move = available(r, s, 'chorus') ? 'chorus' : available(r, s, 'dragon') ? 'dragon' : choose(r, s)
    const snapshot = JSON.stringify(s)
    const next = resolve(r, s, move, grade)
    check(next !== s && snapshot === JSON.stringify(s), 'Illegal step or mutation')
    check(JSON.stringify(next) === JSON.stringify(resolve(r, JSON.parse(snapshot), move, grade)), 'Replay after JSON round trip')
    s = next
  }
  console.log(grade, s.result, 'round', s.round, 'boss HP', s.boss, 'choruses', s.combos)
  check(!!s.result && resolve(r, s, 'attack') === s, 'Stable final result')
  return s
}

check(play(rules, () => 'attack', 'miss').result === 'defeat', 'A single repeated command should lose')
check(play(rules, tactical, 'miss').result === 'victory', 'Victory must be possible without timing')
const skilled = play(rules, specials, 'perfect')
check(skilled.result === 'victory' && skilled.round >= 5 && !!skilled.eclipseRound, 'Skilled play should still see phase two')
check(play(rules, () => 'guard', 'perfect').result === 'timeout', 'Stalling')
check(play(umbra, specials, 'perfect').result === 'victory', 'Hard preset should be winnable')
check(play(configure(raw, 'mercy'), specials, 'miss').result === 'victory', 'Gentle needs neither guard nor timing')
