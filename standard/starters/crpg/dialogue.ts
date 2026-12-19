import type { Adventure, Icon, Page } from './adventure.ts'
import { goal, line, names, rules, story, twist } from './theme.ts'

export interface Reply {
  text: string
  run(): void
  tag?: string
  locked?: boolean
  danger?: boolean
  icon?: Icon
}
export interface Dialogue {
  speaker: string
  face: 'hero' | 'warden' | 'elder' | 'grave' | 'chest' | 'bell'
  role: string
  words: string
  replies: Reply[]
}

function say(face: Dialogue['face'], speaker: string, role: string, words: string, ...replies: Reply[]): Dialogue {
  return { face, speaker, role, words: line(words), replies: replies.map(item => ({ ...item, text: line(item.text) })) }
}

/** Each page describes both the buttons to draw and what choosing them does. */
export function dialogue(game: Adventure): Dialogue | undefined {
  const r = game.run
  const leave = { text: 'Step away.', run: () => game.leave() }
  const reply = (text: string, page: Page): Reply => ({ text, run: () => game.show(page) })
  const elder = (words: string, ...replies: Reply[]) => say('elder', names.elder, 'Herbalist', words, ...replies)
  const guard = (words: string, ...replies: Reply[]) => say('warden', names.warden, 'Warden', words, ...replies)
  switch (game.page) {
    case 'elder': {
      const greeting = { none: story.elder, voice: story.elderVoice, proof: story.elderProof, duel: story.elderDuel }
      const choices: Reply[] = []
      if (!game.passed) choices.push({
        text: 'What would make him listen?', tag: r.clue ? 'Recall' : '+' + rules.elderBonus + ' Voice',
        run: () => {
          game.show('clue')
          if (!r.clue) game.reward('quill', '+' + rules.elderBonus + ' Voice')
          r.clue = true
        },
      })
      if (twist.enabled) choices.push({
        text: 'What do you know about the bell?', tag: r.secret ? 'Recall' : 'Lore',
        run: () => {
          game.show('secret')
          if (!r.secret) game.reward('spirit', 'Learned the second toll')
          r.secret = true
        },
      })
      return elder(greeting[r.route], ...choices, leave)
    }
    case 'clue':
    case 'secret':
      return elder(game.page === 'clue' ? story.elderClue : twist.secret,
        { text: 'Thank you, {elder}.', run: leave.run }, reply('One more thing…', 'elder'))
    case 'grave':
      if (r.inscription) return say('grave', 'Watchman’s grave', 'Inscription', story.inscription, leave)
      return say('grave', 'Watchman’s grave', 'Memorial', story.grave,
        { text: 'Scrape away the wax.', tag: '+' + rules.graveBonus + ' Voice',
          run: () => {
            r.inscription = true
            game.show('name')
            game.reward('letter', 'Name revealed  ·  +' + rules.graveBonus + ' Voice')
          } }, leave)
    case 'name':
      return say('grave', 'Watchman’s grave', 'Inscription', story.inscription,
        { text: 'Remember the name.', run: leave.run })
    case 'chest':
      if (r.kit !== 'none') return say('chest', 'Supply chest', 'Searched', 'You leave the rest for the Watch.', leave)
      return say('chest', 'Supply chest', rules.chestTonics ? 'Includes ' + names.potion + ' ×' + rules.chestTonics : 'Field kit', story.chest,
        { text: 'Wear the {pin}.', icon: 'pin', tag: '+' + rules.pinBonus + ' Voice', run: () => game.equip('pin') },
        { text: 'Take the whetstone. Hone your blade.', icon: 'sword', tag: '+' + rules.bladeBonus + ' Steel', run: () => game.equip('blade') },
        leave)
    case 'warden':
      if (game.passed) return guard(story.parting, leave)
      return guard(story.guard,
        { ...reply(goal.plea, 'appeal'), tag: 'Talk' },
        { text: 'Draw your sword.', tag: 'Duel', danger: true, run: () => game.beginDuel() },
        { text: 'I’ll search the keep.', run: leave.run })
    case 'appeal': {
      const missing = r.kit === 'blade' ? 'Badge left behind' : !r.inscription ? 'Read memorial' : 'Need badge'
      return guard(story.appeal,
        { text: game.proof ? story.proof : 'Show his badge and name the last rider.',
          tag: game.proof ? 'Proof' : missing, locked: !game.proof, run: () => game.permit('proof') },
        { text: goal.argument, tag: 'Voice ' + game.voice + '/' + rules.voiceCheck,
          locked: !game.persuasive, run: () => game.permit('voice') },
        { text: 'I’ll come back.', run: leave.run })
    }
    case 'pass':
      return guard(r.route === 'proof' ? story.recognition : story.persuaded,
        { text: 'I’ll take it from here.', run: leave.run })
    case 'yield':
      return say('warden', names.warden, 'Duel won', story.defeated,
        { text: 'Sheathe your blade.', run: leave.run })
    case 'bell':
      return say('bell', names.bell, 'The belfry', goal.atRope,
        { text: goal.ring, icon: 'bell', run: () => game.ring(false) },
        ...(twist.enabled ? [{ text: game.canCall ? twist.choice : line(twist.hint),
          locked: !game.canCall, icon: 'spirit' as const, run: () => game.ring(true) }] : []), leave)
  }
}
