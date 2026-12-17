// The two local play samples (prototype play.js), verbatim: story vignettes with a second choice for the
// first collection, and the timing game's verbs, markers and outcomes. Marker colours are token variables
// (the prototype's literals by value).
import type { ReactNode } from 'react';

/** [opening, choice A, choice B, result of A, result of B] */
export type Vignette = readonly [string, string, string, string, string];

export const VIGNETTES: Readonly<Record<string, Vignette>> = {
  g011: ['A councillor buys a blank page of your ledger. He wants it to stay blank.', 'Take the coin', 'Keep the page', 'By dawn three other councillors have paid you to write on it.', 'He bows. The guards outside are suddenly at your service.'],
  g013: ['Your map has grown an island overnight. The bank claims it as collateral.', 'Fold it under', 'Name the island', 'The island vanishes. So does your left pocket.', 'The first settlers arrive with a deed bearing your signature.'],
  g015: ['A guest asks for the room you lived in as a child.', 'Hand over a key', 'Call the manager', 'Upstairs, your father’s radio starts playing.', 'Your own voice answers from under the desk.'],
  g017: ['The god of beans demands rain. The god of laundry has just hung out the sheets.', 'Order a shower', 'Call for sunshine', 'The bean crop doubles. The laundry declares war.', 'A small, indignant thundercloud moves into your shoe.'],
  g019: ['The oldest receipt on the ship is for one passenger, returned unused.', 'Check the hold', 'Approve the books', 'In the dark, a row of perfect ledgers is quietly breathing.', 'A new line appears. One auditor, returned unused.'],
  g020: ['Your father left two bottles. One is warm.', 'Open the warm one', 'Hide them both', 'A familiar voice asks you to lock the cellar.', 'At supper your aunt pours a glass from a third bottle.'],
  g022: ['The road splits at the ash tree. Two pilgrims swear they know the way.', 'Follow the bells', 'Follow the river', 'You find the chapel. Someone has carried it here brick by brick.', 'The water is hot. Across the ford, a child waves a green flag.'],
  g023: ['The vendor offers you a face nobody remembers.', 'Put it on', 'Offer your own', 'The guards look straight through you. So does your sister.', 'The vendor smiles at you with your mother’s eyes.'],
  g025: ['Three knocks on the door. Below the kitchen, a spoon hits the floor.', 'Drop the dishes', 'Answer the door', 'Porcelain covers the noise. Your brother starts laughing from nerves.', 'It’s the baker. He has brought bread for one extra guest.'],
  g027: ['Between songs, the pianist slips you a note in your own handwriting.', 'Sing the note', 'Tuck it away', 'Three people get up to leave. The blackmailer stays.', 'The pianist begins a tune you promised never to sing again.'],
  g029: ['Your neighbour has a photograph of your old house.', 'Ask about the tree', 'Change the subject', 'She was the one who planted it. She knows exactly who you are.', 'She slips the photograph under your cup and leaves.'],
  g031: ['Grandmother wrote “a handful of summer” in the margin.', 'Ask the gardener', 'Ask the baker', 'She gives you seven warm plums and asks for a seat at the table.', 'He presses a jar of candied lemon peel into your hands.'],
  g033: ['The groom’s family have eaten the table plan.', 'Seat them together', 'Bring out the cake', 'The first dance starts early. Nobody remembers the feud until dinner.', 'The moths arrive in a cloud of sugar and good intentions.'],
  g035: ['There is enough power left for a single record.', 'Play a lullaby', 'Read out names', 'All over the city, bedroom lights go out. The grid holds.', 'Every name answers at once. The tower begins to glow.'],
  g037: ['The doctor and the gravedigger arrive for the last bottle.', 'Trust the doctor', 'Trust the digger', 'At dawn the doctor returns with the recipe, written on a cuff.', 'He carries it up the hill to the only well still open.'],
  g039: ['The clock has struck thirteen. The witness swears it has no bell.', 'Inspect the dial', 'Listen again', 'The minute hand points to a line of dust on the wall.', 'A chime answers from the witness’s pocket.'],
  g000: ['A ship appears in the margin of your ledger. It has no name.', 'Write your name', 'Leave it blank', 'Wet boots on the stairs. The keeper who steps inside has your face.', 'At dawn the ship is gone. The page smells of oranges and salt.'],
  g002: ['Someone on line three is broadcasting tomorrow’s weather in your voice.', 'Put them on air', 'Cut the feed', 'Every radio in town goes quiet. Outside, it starts to snow.', 'The studio clock jumps ahead a day. You can still hear breathing.'],
  g004: ['A glass pear holds the first day of school. Your brother wants it back.', 'Pick the pear', 'Let it grow', 'The glass shatters in your hands. Suddenly you remember his name.', 'By spring, the garden is full of school bells.'],
  g005: ['A brass key turns up beneath the pier. The mayor’s boots are still wet.', 'Follow the mayor', 'Try the boathouse', 'He walks straight into the sea. The tide retreats another mile.', 'The harbour map on the wall has your house circled.'],
  g007: ['The defendant has eaten the evidence. The judge offers you a biscuit.', 'Take the biscuit', 'Object', '“An accomplice!” squeaks the clerk, triumphantly.', 'The jury of twelve rolls into a single indignant ball.'],
  g009: ['Your last passenger is carrying a lit lantern. The dead travel in darkness.', 'Blow it out', 'Let it burn', 'A second boat bumps softly into yours. Nobody is rowing.', 'On the far bank, an entire village lights up in reply.'],
};

/** A second choice for each branch of the first collection's stories: [choice A, choice B, end A, end B]. */
export type Ending = readonly [string, string, string, string];

export const ENDINGS: Readonly<Record<string, readonly [Ending, Ending]>> = {
  g000: [
    ['Give up the lamp', 'Ask for a name', 'The light doubles. For once, every ship finds the harbour.', '“Yours,” says the keeper. The ledger closes on your fingers.'],
    ['Follow the scent', 'Tear out the page', 'At the foot of the stairs, a whole orchard sways with the tide.', 'A tiny paper boat drifts away with the last of the fog.'],
  ],
  g002: [
    ['Go outside', 'Read the forecast', 'Every flake is warm. From the station roof, someone waves you back inside.', 'You predict sunshine. A light comes on in every house at once.'],
    ['Hang up', 'Ask who’s there', 'A year later the phone rings. You let it.', 'A voice says “You, yesterday.” You know the weather by heart.'],
  ],
  g004: [
    ['Call for him', 'Collect the shards', 'He answers from the top of the tree, his pockets full of first days.', 'Back at the house you piece together a window overlooking your old school.'],
    ['Ring the smallest', 'Close the gates', 'Your brother turns up with a lunchbox big enough for two.', 'All night the teachers knock. By morning the fruit is ripe.'],
  ],
  g005: [
    ['Follow his steps', 'Look behind you', 'The town you find under the harbour has just elected a new mayor.', 'Every door in town stands open. On the pier lies a second key.'],
    ['Go home', 'Turn the map over', 'The key fits. The mayor is sitting in your kitchen, drying his boots.', 'The other side is a plan of the harbour at high tide. Your house is a boat.'],
  ],
  g007: [
    ['Share it', 'Swallow the rest', 'The court declares a recess for tea. The crumbs are put on probation.', 'The judge sentences you both to bake another batch.'],
    ['Call a recess', 'Roll them outside', 'Nobody unrolls until the biscuit tin is empty. Case dismissed.', 'The court settles at the foot of a hedge. The defendant wins on home turf.'],
  ],
};

/** How a timing sample ends, per game. */
export const OUTCOMES: Readonly<Record<string, string>> = {
  g001: 'Three perfect wingbeats. The moth slips past the lamp into the cool night.',
  g003: 'Delivery complete. A tiny green hand reaches out to sign for the parcel.',
  g006: 'The beacon lights up. The first message arrives just ahead of the storm.',
  g008: 'The room turns one last time, and the clock stops.',
};

/** The button word of each timing sample. */
export const VERBS: Readonly<Record<string, string>> = {
  g001: 'Flutter', g003: 'Deliver', g006: 'Grow', g008: 'Flip', g010: 'Glaze', g012: 'Conduct', g014: 'Sneak', g016: 'Run', g018: 'Swing',
  g021: 'Tilt', g024: 'Step', g026: 'Bake', g028: 'Strike', g030: 'Lift', g032: 'Jump', g034: 'Clear', g036: 'Race', g038: 'Brake',
};

/** The little sprite that crosses the meter (50 x 50 grid); games without one show a star. */
export const MARKERS: Readonly<Record<string, ReactNode>> = {
  g001: (
    <g style={{ stroke: 'var(--c-c88743)' }} strokeWidth="1.5" strokeLinejoin="round">
      <path className="wing" style={{ fill: 'var(--c-ffffec)' }} d="M25 25L3 9 10 27 5 38 21 34Z" />
      <path className="wing" style={{ fill: 'var(--c-ffefc6)' }} d="M25 25L48 7 42 27 45 38 29 34Z" />
      <path d="M3 9L17 24L10 27L23 31M48 7L34 24L42 27L27 31" fill="none" />
      <ellipse cx="25" cy="27" rx="4" ry="10" style={{ fill: 'var(--c-e95234)' }} />
      <path d="M25 19L21 11M25 19L30 11" fill="none" />
    </g>
  ),
  g003: (
    <>
      <path d="M21 13L7 9 11 22 5 26 12 30 7 42 21 37Z" style={{ fill: 'var(--c-ff6332)' }} />
      <path d="M17 25L1 18 5 25 1 32Z" style={{ fill: 'var(--c-ffcc58)' }} />
      <path d="M13 18Q35 8 48 25Q35 42 13 32Z" style={{ fill: 'var(--c-fff1d2)', stroke: 'var(--c-1b2840)' }} strokeWidth="2" />
      <circle cx="31" cy="25" r="6" style={{ fill: 'var(--c-53b6ec)', stroke: 'var(--c-1b2840)' }} strokeWidth="2" />
      <path style={{ fill: 'var(--c-f35c25)' }} d="M40 18L48 25 40 33Z" />
    </>
  ),
  g006: (
    <g style={{ stroke: 'var(--c-203930)' }} strokeWidth="2">
      <path d="M24 43L25 20" fill="none" style={{ stroke: 'var(--c-eee955)' }} strokeWidth="4" />
      <path d="M25 25Q6 29 5 10Q25 6 25 25Z" style={{ fill: 'var(--c-bbff68)' }} />
      <path d="M25 31Q25 12 45 10Q44 30 25 31Z" style={{ fill: 'var(--c-7adb6a)' }} />
    </g>
  ),
  g008: (
    <>
      <path style={{ stroke: 'var(--c-fff)', fill: 'var(--c-b700ff)' }} strokeWidth="3" d="M25 4L46 25 25 46 4 25Z" />
      <path d="M25 12L37 29 25 25 13 29Z" style={{ fill: 'var(--c-fff)' }} />
    </>
  ),
};

/** Where the target band sits for each of the three hits (meter samples), and its width. */
export const METER_ZONES: readonly (readonly [string, string])[] = [
  ['35%', '30%'],
  ['60%', '27%'],
  ['19%', '24%'],
];
/** The orbit sample's goal angle per hit, in degrees. */
export const ORBIT_GOALS: readonly number[] = [135, 310, 65];
