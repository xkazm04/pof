// The showcase sentences that depend on whether any game can be played on this copy of the site. A public build
// offers no Play (the builds are not hosted yet, see ./playable.ts), so it must not invite the visitor to play.

export interface ShowcaseWords {
  /** Ends the page's intro. */
  readonly invite: string;
  /** Leads the grid of ten. */
  readonly pick: string;
  /** The closing note: what is real here. */
  readonly real: string;
}

export function showcaseWords(anyPlayable: boolean): ShowcaseWords {
  return anyPlayable
    ? {
        invite: 'Pick one, play it right here, then start your own.',
        pick: 'Pick one to see it up top, and play it there.',
        real: 'The ten games are real: the clips are recorded from them and Play opens the game itself.',
      }
    : {
        invite: 'Pick one, watch it being played, then start your own.',
        pick: 'Pick one to see it up top.',
        real: 'The ten games are real, and the clips are recorded from them.',
      };
}
