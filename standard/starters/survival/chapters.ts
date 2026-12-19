import type { Choice } from '@pof-std/story-engine'
import type { Resource, Theme } from './theme.ts'

export const gear = [
  'fish', 'axe', 'radio', 'stew',
  'fire', 'blanket', 'shoes', 'light',
  'tins', 'pack', 'rope', 'dog',
  'pine', 'map', 'flare', 'cabin',
] as const
export type Item = typeof gear[number]
type Condition = NonNullable<Choice['when']>
export type Passage = string | [Condition, string]
export type Action = {
  id: string
  label: string
  item: Item
  effects: Partial<Record<Resource, number>>
  when?: Condition
}
export type Chapter = {
  place: string
  title: string
  lines: Passage[]
  actions: Action[]
}

export const took = (place: string, value: string): Condition => ({ flag: place, op: 'eq', value })
const other = (place: string, value: string): Condition => ({ flag: place, op: 'ne', value })
const pick = (id: string, label: string, item: Item, effects: Action['effects'], when?: Condition): Action =>
  ({ id, label, item, effects, when })

// The place name is also the memory of what you did there. Conditional alternatives
// share a position, so you see three choices even when an earlier decision pays off.
export function chapters({ goal, tuning: t, twist }: Theme): Chapter[] {
  const { gather, nightCost: night, blizzardCost: storm, finalCost: last } = t
  const dogCame = other('visitor', 'bar')
  const hasSignal = goal.days >= 4 ? took('cache', 'flare') : took('dawn', 'radio')

  const dawn: Chapter = {
    place: 'dawn', title: goal.opening, lines: [goal.mission],
    actions: [
      pick('fish', 'Fish the lake', 'fish', { food: gather, warmth: -1 }),
      pick('wood', 'Chop firewood', 'axe', { warmth: gather, food: -1 }),
      pick('radio', 'Fix the radio', 'radio', { morale: gather, warmth: -1 }),
    ],
  }

  const hearth: Chapter = {
    place: 'hearth', title: 'The First Night',
    lines: [
      [took('dawn', 'fish'), '{cook} hangs six silver trout above the stove.'],
      [took('dawn', 'wood'), 'The sap in your fresh pine spits and crackles.'],
      [took('dawn', 'radio'), 'Static clears for two words. “Sit tight.”'],
      'Ice creeps across the inside of the windows.',
    ],
    actions: [
      pick('vigil', 'Tell stories', 'light', { morale: 1, warmth: -night }),
      pick('stew', 'Cook a stew', 'stew', { warmth: 1, food: -night }),
      pick('ration', 'Cut rations', 'tins', { food: 1, morale: -night }),
    ],
  }

  const cache: Chapter = {
    place: 'cache', title: 'The Lookout',
    lines: [
      [took('hearth', 'stew'), 'A thermos of last night’s stew gets you to the top.'],
      [took('hearth', 'vigil'), '{scout} was right about the hidden cache.'],
      [took('hearth', 'ration'), 'On an empty stomach, the climb takes all morning.'],
      'There’s room for one thing in your pack.',
    ],
    actions: [
      pick('tins', 'Take the tins', 'tins', { food: gather, warmth: -2 }),
      pick('wool', 'Pack blankets', 'blanket', { warmth: gather, food: -2 }),
      pick('flare', 'Save the flare', 'flare', { morale: 2, food: -1 }),
    ],
  }

  const visitor: Chapter = {
    place: 'visitor', title: 'A Knock in the Dark',
    lines: [
      ...(goal.days >= 4 ? [
        [took('cache', 'tins'), 'One tin stands open.'],
        [took('cache', 'wool'), 'You unfold the blankets.'],
        [took('cache', 'flare'), 'You stash the flare for rescue day.'],
      ] as Passage[] : []),
      twist.visitor,
    ],
    actions: [
      pick('feed', 'Feed {dog}', 'dog', { morale: 2, food: -twist.feedCost }),
      pick('warm', 'Share the fire', 'fire', { morale: 1, warmth: -night }),
      pick('bar', 'Bar the door', 'cabin', { warmth: 1, morale: -night }),
    ],
  }

  const sled: Chapter = {
    place: 'sled', title: 'Out on the Ice',
    lines: [
      [took('visitor', 'feed'), 'After breakfast, {dog} leads you to a broken sled.'],
      [took('visitor', 'warm'), 'Thawed out, {dog} races back to a broken sled.'],
      [took('visitor', 'bar'), 'A trail of paw prints ends at a broken sled.'],
      'Boot prints lead into the ravine.',
    ],
    actions: [
      pick('follow', 'Follow {dog}', 'dog', { morale: 2, warmth: -Math.max(1, 3 - twist.trailBonus) }, dogCame),
      pick('track', 'Track the driver', 'shoes', { morale: 2, warmth: -3 }, took('visitor', 'bar')),
      pick('strip', 'Empty the sled', 'tins', { food: 3, morale: -night }),
      pick('leave', 'Leave a meal', 'pack', { morale: 1, food: -night }),
    ],
  }

  const blizzard: Chapter = {
    place: 'blizzard', title: 'Whiteout',
    lines: [
      [took('sled', 'follow'), '{dog} noses a mitten. You carry the driver home.'],
      [took('sled', 'track'), 'You bring the driver home. {dog} trots in at her heels.'],
      [took('sled', 'leave'), 'From the porch, you can just see your pack on the ice.'],
      [took('sled', 'strip'), 'Nobody touches the driver’s biscuits.'],
      'A gale rips the shutters off.',
    ],
    actions: [
      pick('burn', 'Burn the bunks', 'axe', { warmth: 2, morale: -storm }),
      pick('watch', 'Stand guard', 'light', { morale: 1, warmth: -storm }),
      pick('broth', 'Serve hot broth', 'stew', { warmth: 1, food: -storm }),
    ],
  }

  const river: Chapter = {
    place: 'river', title: 'A Break in the Storm',
    lines: [
      [took('blizzard', 'burn'), 'The bunks are ash. {scout} slept on the table.'],
      [took('blizzard', 'watch'), 'At the end of your watch, the wind dies.'],
      [took('blizzard', 'broth'), 'You wake with the soup pot still in your lap.'],
      [took('dawn', 'fish'), 'The lines you set the first morning tug at their stakes.'],
      [took('dawn', 'wood'), 'You know where to find more of that dry pine.'],
      [took('dawn', 'radio'), 'On the radio you fixed, a pilot asks for your position.'],
    ],
    actions: [
      pick('nets', 'Check your lines', 'fish', { food: gather + 1, warmth: -1 }, took('dawn', 'fish')),
      pick('trout', 'Spear a trout', 'fish', { food: gather, warmth: -2 }, other('dawn', 'fish')),
      pick('logs', 'Split dry logs', 'axe', { warmth: gather + 1, morale: -1 }, took('dawn', 'wood')),
      pick('branches', 'Gather kindling', 'pine', { warmth: gather, morale: -2 }, other('dawn', 'wood')),
      pick('call', 'Call for help', 'radio', { morale: gather + 1, food: -1 }, took('dawn', 'radio')),
      pick('mark', 'Mark the trail', 'map', { morale: gather, food: -2 }, other('dawn', 'radio')),
    ],
  }

  const lights: Chapter = {
    place: 'lights', title: 'The Green Curtains',
    lines: [
      [took('river', 'call'), '“See you tomorrow,” the pilot says.'],
      [other('river', 'call'), 'Green light ripples over {lake}.'],
      [{ any: [took('sled', 'track'), took('sled', 'follow')] }, 'The driver stirs. “At home we call them the green curtains.”'],
      [{ any: [took('sled', 'leave'), took('sled', 'strip')] }, '“I’d give a week’s pay for this view back home,” says {cook}.'],
    ],
    actions: [
      pick('meal', 'Feast together', 'stew', { morale: 2, food: -night }),
      pick('view', 'Watch the sky', 'blanket', { morale: 1, warmth: -night }),
      pick('work', 'Pack for dawn', 'pack', { food: 1, morale: -night }),
    ],
  }

  const ridge: Chapter = {
    place: 'ridge', title: 'The Last Mile',
    lines: [
      [took('dawn', 'radio'), 'Your radio crackles. “Landing at sundown.”'],
      [other('dawn', 'radio'), '{scout} spots a red plane banking over the pass.'],
      'You need to reach {lake} before dark.',
    ],
    actions: [
      pick('steep', 'Climb the ridge', 'rope', { morale: 1, food: -night }),
      pick('ice', 'Cross the river', 'shoes', { food: 1, warmth: -night }),
      pick('slow', 'Take the detour', 'map', { warmth: 1, morale: -night }),
    ],
  }

  const shore: Chapter = {
    place: 'shore', title: 'One Last Signal',
    lines: [
      [took('ridge', 'steep'), 'You slide the last hundred yards on your backs.'],
      [took('ridge', 'ice'), 'Your cuffs freeze solid on the far bank.'],
      [took('ridge', 'slow'), 'The sun is slipping behind the pines as you arrive.'],
      'The plane circles overhead. Make it count.',
    ],
    actions: [
      pick('flare', goal.days >= 4 ? 'Fire the flare' : 'Radio the pilot', goal.days >= 4 ? 'flare' : 'radio',
        { warmth: -1 }, hasSignal),
      pick('wave', 'Wave the lantern', 'light', { warmth: -last }, { not: hasSignal }),
      pick('signal', 'Build a beacon', 'fire', { food: -last }),
      pick('flag', 'Burn the packs', 'pack', { morale: -last }),
    ],
  }

  return [
    dawn, ...(goal.days >= 4 ? [hearth, cache] : []),
    visitor, sled, blizzard, ...(goal.days === 5 ? [river, lights] : []),
    ridge, shore,
  ]
}
