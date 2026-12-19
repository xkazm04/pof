import type { Place, EndingId, Theme } from './theme.ts'

// Each row of three moves goes in party order. The story compiler creates
// both sides of each check, including the written cost of a failed roll.
export const helps = {
  troll: 'Troll’s favor', wolf: 'White wolf', rope: 'Mill rope',
  wisp: 'Wisp', key: 'Brass key', rose: 'Thorn rose',
}

export type Help = keyof typeof helps
export type Move = {
  action: string
  stake: string
  fullStake?: string
  hit: string
  miss: string
  boon?: Help
  heart?: boolean
  luck?: boolean
  aid?: Help[]
  to?: Place | EndingId
}

export type Chapter = {
  id: number
  n: number
  title: string
  line: string
  next: Place
  moves: [Move, Move, Move]
}

export function encounters({ twist, names, tuning }: Theme): Record<Place, Chapter> {
  const aid = '+' + tuning.assist
  return {
    bridge: {
      id: 100, n: 1, title: 'The Bridge Troll', next: 'wolf',
      line: '“No toll, no bell!” A troll blocks the bridge as briars creep toward {village}.',
      moves: [
        {
          action: 'Challenge him to a duel', boon: 'troll',
          stake: 'Win his favor. ' + aid + ' to {hero} at the gate.',
          hit: '{hero} taps his thumb with a sword. “Yield!” The troll laughs so hard he offers to help at the tower.',
          miss: 'He flicks {hero} clear across the river. “Shiny enough,” he chuckles, pocketing a dented helmet.',
        },
        {
          action: 'Sneak under the bridge', to: 'mill',
          stake: 'Take the hidden route through the old mill.',
          hit: '{scout} finds a ledge tucked under the arch. It leads straight to a mill, thick with the smell of cinnamon.',
          miss: 'The ledge crumbles. Two wet tails and a very cross ball of feathers wash up on the forest road.',
        },
        {
          action: 'Conjure fool’s gold', luck: true,
          stake: 'Keep a lucky coin for an extra reroll.',
          hit: '{mage} shakes a shower of coins out of a cloud. All but one turn back to mist on the far bank.',
          miss: 'The troll bites a coin. It pops. A very large sneeze sweeps you into a thorn bush across the bridge.',
        },
      ],
    },
    wolf: {
      id: 200, n: 2, title: 'The White Wolf', next: 'stair',
      line: 'Briars bite into a wolf’s paw. She bares her teeth as the thorns creep up her leg.',
      moves: [
        {
          action: 'Cut the wolf free', boon: 'wolf',
          stake: 'Earn an ally. ' + aid + ' to {scout} at the gate.',
          hit: '{hero} slips a blade under the thorns. The wolf licks a startled nose and bounds toward the tower.',
          miss: 'One vine snaps back like a whip. The wolf bolts into the woods, trailing thorns.',
        },
        {
          action: 'Slip past in the brush',
          stake: 'Avoid her teeth, but leave her behind.',
          hit: '“Eyes on my tail,” whispers {scout}. Only the ferns hear you pass. A howl follows you uphill.',
          miss: 'A twig cracks. The wolf lunges. {scout} escapes with a tooth-shaped hole in one boot.',
        },
        {
          action: 'Mend the wounded paw', boon: 'wolf', heart: true,
          stake: 'Befriend the wolf and heal one heart.',
          fullStake: 'Befriend the wolf. ' + aid + ' to {scout} at the gate.',
          hit: 'A warm light spills from {mage}’s wings. Old bruises fade. The wolf noses you toward the tower.',
          miss: 'The thorns drink the spell and bloom. You dive out of reach, scratched from ear to ankle.',
        },
      ],
    },
    mill: {
      id: 300, n: 2, title: 'The Old Mill', next: 'stair',
      line: 'A runaway wheel churns the flooded mill. Ropes, bread and a heavy strongbox race past.',
      moves: [
        {
          action: 'Lasso the wheel', boon: 'rope',
          stake: 'Keep the rope. ' + aid + ' to {scout} at the gate.',
          hit: 'The wheel shudders to a stop. “Taking this,” says {hero}, winding a coil of stout rope.',
          miss: 'The rope pulls {hero} in. Two dizzy turns later, the wheel spits you out on the stairs.',
        },
        {
          action: 'Crack the strongbox', luck: true,
          stake: 'Pocket a lucky penny for an extra reroll.',
          hit: '“The baker’s emergency fund.” {scout} splits a cinnamon roll three ways and pockets a lucky penny.',
          miss: 'The box opens. So does a trapdoor beneath it. You land in a hard heap of stale bread.',
        },
        {
          action: 'Freeze the millrace',
          stake: 'Take the safest path past the wheel.',
          hit: 'The torrent turns to glass. {mage} sails across on a stolen baking tray.',
          miss: 'The ice cracks under a sack of flour. Coughing up paste, you stagger to shore.',
        },
      ],
    },
    stair: {
      id: 400, n: 3, title: 'The Sunken Stair', next: 'gate',
      line: 'Water rushes up the tower steps. A blue flame hovers over a brass key in the current.',
      moves: [
        {
          action: 'Carry the party up',
          stake: 'Leave the key and outrun the flood.',
          hit: 'With one friend under each arm, {hero} takes the steps three at a time. “I could have flown,” says {mage}.',
          miss: 'A step gives way. {hero} holds everyone above water, but takes a knee to the chin.',
        },
        {
          action: 'Dive for the key', boon: 'key',
          stake: 'Pocket the key. ' + aid + ' to {scout} at the bell.',
          hit: '{scout} surfaces with a key between sharp teeth. A tiny pair of wings is stamped into the brass.',
          miss: 'The current pins {scout} against the steps. You haul your friend out just in time. The key sinks.',
        },
        {
          action: 'Befriend the flame', boon: 'wisp',
          stake: 'Guide a wisp home. ' + aid + ' to {mage} at the gate.',
          hit: '“Cold feet?” {mage} opens a warm wing. The little flame nestles under it, humming.',
          miss: 'The flame dives underwater. A cloud of scalding steam chases you up the stairs.',
        },
      ],
    },
    gate: {
      id: 500, n: 4, title: 'The Thorn Knight', next: 'bell',
      line: 'A hollow suit of armor guards the belfry. Black vines flex inside its visor.',
      moves: [
        {
          action: 'Shatter its shield', aid: ['troll'], luck: true,
          stake: 'Claim the lucky clover on its shield.',
          hit: '{hero} strikes the shield like a gong. The armor falls apart, leaving a single golden clover.',
          miss: 'The shield holds. {hero} takes a hard knock before squeezing past the rusty giant.',
        },
        {
          action: 'Vault the knight', aid: ['wolf', 'rope'],
          stake: 'Catch your breath and heal one heart.', heart: true,
          fullStake: 'Slip inside. Hearts already full.',
          hit: '{scout} lands on the latch. A quick turn seals the knight outside. At last, a moment to bandage up.',
          miss: 'A vine catches {scout} in midair. {hero} cuts it loose, but the landing hurts.',
        },
        {
          action: 'Turn thorns to roses', aid: ['wisp'], boon: 'rose',
          stake: 'Grow a singing rose. ' + aid + ' to {mage} at the bell.',
          hit: 'Roses spill from the visor. The knight bows and hands {mage} a single bloom that sings.',
          miss: 'A storm of thorns answers the spell. You duck through the gate under a tattered cloak.',
        },
      ],
    },
    bell: {
      id: 600, n: 5, title: 'The Living Bell', next: 'bell',
      line: twist.reveal,
      moves: [
        {
          action: twist.finalMoves[0], to: 'ring',
          stake: 'Save ' + names.village + ' for one more night.',
          hit: '{hero} strikes the bronze. One bright scale spins free, and the valley shakes.',
          miss: 'The hammer glances off the rim. A thorn as thick as a wrist curls around the beam.',
        },
        {
          action: twist.finalMoves[1], to: 'free', aid: ['key'],
          stake: 'Free the dragon to sound the alarm.',
          hit: 'Click. {scout} barely has time to duck. A pair of bright wings unfurls in a shower of sparks.',
          miss: 'Smoke pours out of the keyhole. The chain tightens, wrenching {scout} off the beam.',
        },
        {
          action: twist.finalMoves[2], to: 'song', aid: ['rose'],
          stake: 'Give every villager the power to ring.',
          hit: '{mage} whistles the first three notes of a lullaby. A tiny, trembling voice joins in.',
          miss: 'The high note catches in {mage}’s throat. Below, the first vines reach the rooftops.',
        },
      ],
    },
  }
}
