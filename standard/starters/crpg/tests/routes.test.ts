// Run from the starter folder with: node --test tests/routes.test.ts
// The balance assertions use the shipped theme.
import { Adventure, newRun, type Move, type Page, type Place } from '../adventure.ts'
import { Courtyard, START } from '../courtyard.ts'
import { dialogue } from '../dialogue.ts'
import settings from '../theme.json' with { type: 'json' }
import { goal, line, rules, story, twist } from '../theme.ts'

function check(test: boolean, problem: string) {
  if (!test) throw new Error(problem)
}

function choose(game: Adventure, number: number) {
  const reply = dialogue(game)?.replies[number - 1]
  if (!reply || reply.locked) throw new Error('Unavailable choice ' + number + ' on ' + game.page)
  reply.run()
}

function wait(game: Adventure) {
  for (let i = 0; i < 300 && game.delay; i++) game.tick()
  check(!game.delay, 'Stalled on ' + game.beat)
}

function page(game: Adventure, expected: Page) {
  check(game.page === expected, 'Expected ' + expected + ', got ' + game.page)
}

function play(game: Adventure, ...moves: Move[]) {
  for (const move of moves) {
    game.perform(move)
    check(game.delay > 0, 'Could not play ' + move)
    wait(game)
  }
}

function win(game: Adventure, twice: boolean) {
  game.leave()
  game.visit('bell')
  page(game, 'bell')
  choose(game, twice ? 2 : 1)
  wait(game)
  page(game, 'won')
  check(game.run.secondToll === twice, 'Wrong ending')
}

function passage(game: Adventure, place: Place, ...choices: number[]) {
  game.visit(place)
  page(game, place)
  for (const option of choices) choose(game, option)
}

{
  const game = new Adventure()
  game.visit('bell')
  page(game, 'warden')
  choose(game, 1)
  const replies = dialogue(game)!.replies
  check(!!replies[0].locked && !!replies[1].locked, 'Warden can be bypassed at start')
  choose(game, 3)
  page(game, 'map')
  check(game.objective === line(goal.seek), 'Missing guidance after failing a check')
  passage(game, 'grave', 1, 1)
  passage(game, 'chest', 1)
  const tonics = game.run.tonics
  game.equip('blade')
  check(game.run.kit === 'pin' && game.run.tonics === tonics, 'Duplicated loot')
  check(game.objective === line(goal.ready), 'Proof failed to change the goal')
  passage(game, 'warden', 1, 1)
  check(game.run.route === 'proof' && game.voice < rules.voiceCheck, 'Proof must work without persuasion')
  check(!game.canCall, 'Second toll unlocked too soon')
  win(game, false)
}

{
  const game = new Adventure()
  passage(game, 'elder', 1, 2, 1, 2, 2, 1)
  check(game.voice === rules.voice + rules.elderBonus, 'Duplicate conversation reward')
  passage(game, 'grave', 1, 1)
  passage(game, 'warden', 1, 2)
  check(game.run.route === 'voice', 'Speech check failed')
  win(game, true)
  game.restore()
  check(JSON.stringify(game.run) === JSON.stringify(newRun()), 'Failed to reset all discoveries')
}

{
  const game = new Adventure()
  passage(game, 'warden', 2)
  game.perform('slash')
  game.perform('slash')
  check(game.duel.ap === 1, 'Multiple actions during a strike')
  wait(game)
  game.perform('heavy')
  check(!game.delay && game.duel.ap === 1, 'Spent two AP when only one was left')
  play(game, 'guard', 'guard', 'guard')
  check(game.run.hp === rules.maxHp && game.intent.damage === 0, 'Full block or recovery failed')
  play(game, 'heavy', 'heavy', 'slash')
  page(game, 'yield')
  check(game.run.route === 'duel' && game.duel.hp === 0, 'Duel did not grant passage')
  win(game, false)
}

{
  const game = new Adventure()
  passage(game, 'warden', 2)
  play(game, 'heavy')
  check(game.incoming === 8 && game.run.hp === 8, 'Expected a lethal second attack')
  play(game, 'guard')
  check(game.incoming === 4 && game.duel.ap === 1, 'First parry did not change the forecast')
  play(game, 'guard', 'heavy', 'heavy')
  check(game.run.hp === 2 && game.duel.hp === 1, 'Unexpected recovery round or enemy HP')
  play(game, 'guard', 'guard')
  check(game.run.hp === 1 && game.duel.hp === 1 && game.incoming === 4, 'Last stand or intent loop failed')
  play(game, 'slash')
  page(game, 'yield')
}

{
  const game = new Adventure()
  passage(game, 'warden', 2)
  play(game, 'heavy', 'heavy')
  page(game, 'lost')
  check(game.run.hp === 0 && !game.passed, 'Loss must block the rope')
  game.restore()
  passage(game, 'chest', 2)
  check(game.steel === rules.steel + rules.bladeBonus, 'Missing blade upgrade')
  passage(game, 'warden', 2)
  game.perform('heal')
  check(game.run.tonics === 1 && game.duel.ap === 2, 'Wasted tonic at full HP')
  play(game, 'heavy', 'heal')
  check(game.run.tonics === 0 && game.run.hp === rules.maxHp, 'Tonic must heal up to HP cap')
}

{
  const game = new Adventure()
  const map = new Courtyard(game)
  check(!map.walkable(981, 378), 'Isolated corner behind the warden')
  check(!map.walkable(156, 380), 'Isolated corner behind the camp')
  map.hero = { x: 908, y: 383 }
  check(map.walkable(map.hero.x, map.hero.y), 'Invalid starting point for the warden test')
  map.go('warden')
  for (let i = 0; i < 100 && game.page === 'map'; i++) map.tick(0,0)
  page(game, 'warden')
  game.permit('proof')
  game.leave()
  check(map.walkable(map.hero.x, map.hero.y), 'The warden stepped on the courier')
  map.go('bell')
  for (let i = 0; i < 200 && game.page === 'map'; i++) map.tick(0,0)
  page(game, 'bell')
  map.restore()
  map.click({ x: 1110, y: 361 })
  check(map.destination === 'warden', 'Steps should lead to the warden')
  game.restore({ ...newRun(), route: 'voice' })
  map.click({ x: 1110, y: 361 })
  check(map.destination === 'bell', 'Could not climb the steps after gaining passage')
  map.restore()
  map.go('warden')
  for (let i = 0; i < 15; i++) map.tick(0,0)
  check(map.target.id === 'warden', 'Interact changed the destination while walking')
  map.cycle(-1)
  check(!map.path.length && map.target.id === 'chest', 'Reverse target left the old path active')
  map.cycle()
  map.cycle()
  map.cycle()
  check(map.target.id === 'elder', 'Target did not wrap around the courtyard')
  map.go('elder')
  map.tick(1,0)
  check(!map.destination && !map.path.length, 'A new direction must interrupt travel')
}

{
  const game = new Adventure()
  const map = new Courtyard(game)
  map.restore()
  map.tick(-1, 0)
  passage(game, 'chest', 1)
  const save = map.checkpoint()
  const x = map.hero.x
  map.tick(1, 0)
  map.go('elder')
  check(map.restore(save), 'Could not load a valid checkpoint')
  check(map.hero.x === x && map.facing === -1 && !map.destination, 'Did not resume at the saved spot')
  check(game.run.kit === 'pin', 'Save lost inventory')
  check(!map.restore({ ...save, hp: -3 }), 'Invalid HP was allowed')
  check(!map.restore({ ...save, route: 'missing' }), 'Unknown ending was allowed')
  check(!map.restore({}), 'Malformed checkpoint was allowed')
  check(map.restore({ ...save, position: { x: -1, y: 1 }, hp: 1000 }), 'Could not adapt a previous theme')
  check(game.run.hp === rules.maxHp && map.hero.x === START.x, 'Invalid position or health after a theme change')
  check(map.restore(newRun()), 'Older save without a position failed')
}

for (const [route, greeting] of [
  ['voice', story.elderVoice], ['proof', story.elderProof], ['duel', story.elderDuel],
] as const) {
  const game = new Adventure()
  game.restore({ ...newRun(), route })
  game.visit('elder')
  check(dialogue(game)?.words === line(greeting), 'Missing elder response for ' + route)
  choose(game, 1)
  page(game, 'secret')
  check(game.canCall, 'Unable to learn the secret after gaining passage')
}

for (const value of [...Object.values(goal), ...Object.values(twist), ...Object.values(story)]) {
  if (typeof value === 'string') check(!line(value).includes('{'), 'Unknown text token in ' + value)
}

// The two alternate presets can also be beaten without finding the chest.
for (const [id, actions] of [
  ['frost', ['guard', 'slash', 'heavy', 'heal', 'slash', 'heavy', 'heavy']],
  ['story', ['heavy', 'heavy', 'heavy']],
] as const) {
  const variant = settings.variants.find(item => item.id === id)
  const original = { ...rules }
  try {
    Object.assign(rules, variant?.tuning)
    const game = new Adventure()
    passage(game, 'warden', 2)
    play(game, ...actions)
    page(game, 'yield')
    win(game, false)
  } finally {
    Object.assign(rules, original)
  }
}

// Walk to every reachable object from an evenly spaced sample of starting points.
// The bell must redirect to the warden until the player earns passage.
{
  const game = new Adventure()
  const map = new Courtyard(game)
  for (const route of ['none', 'proof', 'duel'] as const) {
    game.run.route = route
    for (let x = 156; x <= 1153; x += 33) {
      for (let y = 382; y < 605; y += 35) {
        if (!map.walkable(x,y)) continue
        for (const site of map.sites) {
          game.leave()
          map.hero = { x, y }
          map.go(site.id)
          for (let i = 0; i < 400 && game.page === 'map'; i++) {
            map.tick(0,0)
            if (!map.walkable(map.hero.x, map.hero.y)) {
              throw new Error('Clipped on the way from ' + x + ',' + y + ' to ' + site.id)
            }
          }
          page(game, !game.passed && site.id === 'bell' ? 'warden' : site.id)
        }
      }
    }
  }
}
