import type theme from './theme.json'

type Names = typeof theme.names
type Decree = keyof typeof theme.tuning.effects
type Memory = 'harvest' | 'bridge' | 'fair' | 'boats' | 'bell' | 'crossing'
type Recall = { flag: Memory, op: 'eq' | 'ne', value: Decree }
type Petition = {
  title: string
  speaker: keyof typeof theme.court
  remember?: Memory
  lines: [text: string, when?: Recall][]
  choices: [id: Decree, label: string, chronicle: string, when?: Recall][]
}

export function recall(flag: Memory, value: Decree): Recall {
  return { flag, op: 'eq', value }
}

// The first four rulings each change a later offer. The last determines the rescue.
export function petitions({ hero }: Names): Petition[] {
  return [
    {
      title: 'The Last Harvest',
      speaker: 'fox',
      remember: 'harvest',
      lines: [
        [`${hero}, rain is coming. Half the barley still stands, and I’ve only six paws to cut it. Who’ll bring it in?`],
      ],
      choices: [
        ['hire', 'Hire more reapers', 'The last sheaf came in with the first drops of rain.'],
        ['levy', 'Draft the villagers', 'All day the looms stood idle while the weavers swung sickles.'],
        ['sale', 'Sell the crop', 'A merchant bought the barley where it stood.'],
      ],
    },
    {
      title: 'The Broken Arch',
      speaker: 'badger',
      remember: 'bridge',
      lines: [
        ['Your reapers got across just in time.', recall('harvest', 'hire')],
        ['The last cart of barley was halfway across.', recall('harvest', 'levy')],
        ['The buyer’s wagons were too heavy.', recall('harvest', 'sale')],
        ['The east arch fell into the river. How do we get folk to market?'],
      ],
      choices: [
        ['stone', 'Pay the masons', 'Each mason carved a paw print in the keystone.'],
        ['toll', 'Build a toll bridge', 'The toll collector took a penny per wheel. A snake crossed for free.'],
        ['ferry', 'Feed a ferry crew', 'The ferrymen ate hot bread between crossings.'],
      ],
    },
    {
      title: 'Market Day',
      speaker: 'owl',
      remember: 'fair',
      lines: [
        ['Our toll has the merchants howling.', recall('bridge', 'toll')],
        ['Our new bridge is thick with traders.', recall('bridge', 'stone')],
        ['Your ferry brought a whole fair to our door.', recall('bridge', 'ferry')],
        ['The guild wants the square till sundown. Shall I draw up terms?'],
      ],
      choices: [
        ['soup', 'Host a free supper', 'The cooks served stew until the moon came up.'],
        ['stalls', 'Tax the stalls', 'Six stallholders packed up before noon.'],
        ['supply', 'Buy winter rye', 'The miller set two cats to guard the rye.'],
      ],
    },
    {
      title: 'Three Red Lights',
      speaker: 'hare',
      remember: 'boats',
      lines: [
        ['See those lanterns? Lowbank’s flooded. They’ll pay for bread, but my crew could get the little ones out tonight.'],
      ],
      choices: [
        ['crew', 'Fund a rescue', 'The last little fox came ashore asleep in a sailor’s cap.'],
        ['cargo', 'Ship them bread', 'Lowbank sent back the bread baskets full of silver.'],
        ['recall', 'Bring our grain home', 'The barges sailed past the red lights with every sack on board.'],
      ],
    },
    {
      title: 'The Seed Vault',
      speaker: 'fox',
      lines: [
        ['The reapers want to buy our spare seed.', recall('harvest', 'hire')],
        ['The families you drafted are still waiting for their wages.', recall('harvest', 'levy')],
        ['Our barley buyer will trade us seed for the village green.', recall('harvest', 'sale')],
        ['I could mill the last sacks or share them for spring.'],
      ],
      choices: [
        ['mill', 'Run the mill', 'The mill wheel turned all night. The seed vault is bare.'],
        ['plant', 'Share the seed', 'Every farmer carried home a pouch for spring.'],
        ['reapers', 'Sell to the reapers', 'The reapers took their seed upriver to start a farm.', recall('harvest', 'hire')],
        ['families', 'Pay the families', 'The weavers hung bright ribbons from their windows.', recall('harvest', 'levy')],
        ['buyer', 'Trade the green', 'A fence went up around the old picnic oak.', recall('harvest', 'sale')],
      ],
    },
    {
      title: 'At the Gates',
      speaker: 'badger',
      lines: [
        ['A hundred wet paws at the gate. They need beds and bread.'],
        ['Your tollhouse is dry, if we move the guards.', recall('bridge', 'toll')],
        ['A silk caravan on your bridge could pay for both.', recall('bridge', 'stone')],
        ['Your ferry crew knows a shoal of fat perch.', recall('bridge', 'ferry')],
      ],
      choices: [
        ['stores', 'Seize private stores', 'The guards left broken locks on a dozen cellar doors.'],
        ['beds', 'Rent the inn', 'The innkeeper made up beds on the billiard tables.'],
        ['booth', 'Open the tollhouse', 'The guards slept under the arch to make room.', recall('bridge', 'toll')],
        ['caravan', 'Tax the caravan', 'One bolt of silk paid for a hundred blankets.', recall('bridge', 'stone')],
        ['catch', 'Pay for a catch', 'The ferry came back with its deck flashing silver.', recall('bridge', 'ferry')],
      ],
    },
    {
      title: 'The Cracked Bell',
      speaker: 'owl',
      remember: 'bell',
      lines: [
        ['The flood bell split. Sell it, recast it, or put food first?'],
        ['Your supper guests sent flour for the smiths.', recall('fair', 'soup')],
        ['The guild will sell us oats if we refund its tax.', recall('fair', 'stalls')],
        ['One baker offers silver for your winter rye.', recall('fair', 'supply')],
      ],
      choices: [
        ['bell', 'Sell the bell', 'The foundry weighed the bell, rope and all.'],
        ['bronze', 'Cast a new bell', 'The smith cast a bell so deep it shook the spoons in the kitchen.'],
        ['kitchen', 'Keep the flour', 'The smiths went hungry. The palace ovens smoked till dawn.', recall('fair', 'soup')],
        ['guild', 'Refund the guild', 'The merchants delivered oats in the same carts that took the tax away.', recall('fair', 'stalls')],
        ['grist', 'Sell our rye', 'The baker handed over a purse white with flour.', recall('fair', 'supply')],
      ],
    },
    {
      title: 'The Last Crossing',
      speaker: 'hare',
      remember: 'crossing',
      lines: [
        ['Your bell drew Lowbank to the shore.', recall('bell', 'bronze')],
        ['Lowbank waits at the shore.', { flag: 'bell', op: 'ne', value: 'bronze' }],
        ['Light the way or send sleds?'],
        ['The kits we saved know a shortcut to the boats.', recall('boats', 'crew')],
        ['They’ll pay to hire our bread boats again.', recall('boats', 'cargo')],
        ['Or we can commandeer their grain boats.', recall('boats', 'recall')],
      ],
      choices: [
        ['lanterns', 'Light the river', 'Each bend of the river took a barrel of lamp oil.'],
        ['sleds', 'Send food sleds', 'A line of runners cut across the frozen marsh.'],
        ['rescue', 'Let the kits lead', 'The kits led the sailors to three barges laden with oats.', recall('boats', 'crew')],
        ['flotilla', 'Charter the fleet', 'Lowbank paid its last silver to charter the bread boats.', recall('boats', 'cargo')],
        ['outpost', 'Seize grain boats', 'The guard took the grain boats with their crews still aboard.', recall('boats', 'recall')],
      ],
    },
  ]
}
