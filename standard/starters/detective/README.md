# The Velvet Line

An overnight train, a missing sapphire and three very different accounts of midnight. You play Inspector Finch in this short Detective game for Poof. Find the liar and recover the jewel before the train reaches the border.

## How to play

1. Select a portrait and choose **Question**. Each suspect gives an alibi, and you collect a piece of evidence about someone else.
2. Spend up to two extra questions on luggage. It can pay to revisit someone once you hold evidence about them. Reading your casebook and reviewing an interview are free.
3. Open your **Casebook**. Once you’ve heard all three stories, choose **Compare alibis** to link each claim to the evidence that tests it. Only the thief lies. Each suspect checked a different bag.
4. After all three interviews, **Make an accusation**. Pick a suspect, then the bag you want to open. You can change your mind until you choose **Search**.

The watch advances when you ask a new question. Take as long as you like to read. A case usually takes a minute or two. Catching the culprit and recovering the jewel are separate outcomes, so there are four possible endings.

## Controls

Click or tap a card to select it, then use the buttons below it. For keyboard play, press Tab to enter the game frame.

| Action | Key |
| --- | --- |
| Select a portrait or bag | Left / Right or 1 / 2 / 3 |
| Question, revisit, name the suspect or search | Enter or Space |
| Ask about luggage | L |
| Return from an interview | Enter or Esc |
| Open or close the casebook | N |
| Pair the alibis with evidence in the casebook | C |
| Make an accusation after three interviews | A |
| Change your mind before searching | Esc |
| Replay this version after an ending | R |
| Play the next twist after an ending | Enter or Space |

**New twist** changes the culprit and the clues. Reloading starts the first version. This is a local, single-session story with no save or account required. The game follows your device’s reduced-motion preference.

## Run or reshape

From this starter workspace, run `node poof/standard/packages/engine-play/src/cli.ts game --port 4605` and open the local address it prints. For a copied game, pass its folder to the Poof light player instead.

Edit [theme.json](theme.json) and reload to change the cast, clock, colours or solution. [SHAPE.md](SHAPE.md) maps common requests to the right fields. [NOTES.md](NOTES.md) includes spoilers and verification details.
