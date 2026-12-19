// Optional, never imported by the game. Run from the game frame after a
// theme edit. See NOTES.md. No live run or player data is used.
import { valueAt } from '@pof-std/engine-core'
import { validateGame } from '@pof-std/story-engine'
import { loadTheme } from './theme.ts'
import { buildStory } from './story.ts'
import { Run } from './run.ts'

// Pick a reproducible engine seed for each possible first throw.
function diceSeeds() {
  const values = new Map<number, number>()
  for (let seed = 1; seed <= 1000 && values.size < 20; seed++) {
    values.set(1 + Math.floor(valueAt(seed, 0) * 20), seed)
  }
  if (values.size !== 20) throw Error('Could not generate all 20 faces')
  return values
}

export function verify(preset?: string) {
  const theme = loadTheme(preset)
  const adventure = buildStory(theme)
  const issues = validateGame(adventure.game)
  if (issues.length) throw Error(JSON.stringify(issues))
  const dice = diceSeeds()
  const visited = new Set<string>()
  const endings = new Set<string>()
  const pending = [new Run(adventure, 1)]
  let rolls = 0

  while (pending.length) {
    const start = pending.pop()!
    const screen = start.location
    const key = screen.id + JSON.stringify(start.flags)
    if (visited.has(key)) continue
    visited.add(key)
    if (visited.size > 50000) throw Error('Stopped at 50,000 states. Review the flag bounds.')

    function check(ok: boolean, problem: string) {
      if (!ok) throw Error(problem + ' at ' + key)
    }

    if (screen.ending) {
      check((start.hearts === 0) === (screen.ending.kind === 'bad'), 'Unexpected ending')
      endings.add(screen.locationId)
      continue
    }

    const retry = start.phase === 'result'
    check(retry ? start.canReroll : start.options.length === 3, 'Missing choice')
    const actors = retry ? [start.last!.index] : [0, 1, 2]
    for (const i of actors) {
      const move = start.chapter.moves[i]
      const { target, bonus } = retry ? start.last! : start.inspect(i)
      let wins = 0
      for (const [face, seed] of dice) {
        const run = new Run(adventure, seed)
        run.walk = start.walk
        run.rolls = start.rolls.slice()
        const t = run.roll(i)
        rolls++
        const hit = face === 20 || (face !== 1 && face + bonus >= target)
        check(t.value === face && t.ok === hit && t.bonus === bonus && t.target === target, 'Roll mismatch')
        check(!!t.text.trim(), 'Missing result')
        const luck = start.luck - Number(retry) + Number(hit && !!move.luck)
        check(run.luck === luck && run.canReroll === (!hit && luck > 0), 'Luck mismatch')
        const hp = Math.min(theme.tuning.hearts, start.hearts + Number(hit && !!move.heart))
        check(run.hearts === hp, 'Unexpected heart change')
        if (hit) wins++

        // Only success or failure changes the route, so visit each once.
        if (face !== 1 && face !== 20) continue
        if (run.canReroll) pending.push(run)
        const accepted = new Run(adventure, seed)
        accepted.walk = run.walk
        accepted.rolls = run.rolls
        accepted.proceed()
        check(accepted.hearts === hp - Number(!hit), 'Miss cost mismatch')
        const next = !accepted.hearts ? 'lost' : hit && move.to ? move.to : start.chapter.next
        check(accepted.location.locationId === next, 'Wrong destination')
        pending.push(accepted)
      }
      if (!retry) check(wins * 5 === start.inspect(i).chance, 'Wrong displayed chance')
    }
  }

  for (const id of Object.keys(theme.twist.endings)) {
    if (!endings.has(id)) throw Error('Unreachable ending ' + id)
  }
  return { preset: theme.variant, states: visited.size, rolls, endings: [...endings] }
}
