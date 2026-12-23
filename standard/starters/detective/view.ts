import {
  theme, words, suspects, bags, evidenceFor, openCase, scene, sourceOf,
  type Suspect, type Bag,
} from './case.ts'

type Investigation = ReturnType<typeof openCase>
type Target = Suspect | Bag
const { names } = theme
const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const first = (who: Suspect) => esc(words(`{${who}.first}`))
const img = (id: string, cls = '') => `<img class="${cls}" alt="" draggable="false" src="./art/${esc(id)}.webp">`
const key = (k: string) => `<kbd>${k}</kbd>`
const crest = `<div class="crest" aria-hidden="true"><i></i>${img('sapphire')}<i></i></div>`
const lens = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M15 15l6 6M6 10a4 4 0 0 1 4-4"/></svg>`

function button(action: string, label: string, shortcut: string, style = '') {
  return `<button data-action="${action}" class="action ${style}"><span>${label}${key(shortcut)}</span></button>`
}

export function header(game: Investigation) {
  const hour = (theme.tuning.dawnHour - Math.max(1, game.left) + 24) % 24
  const time = (hour % 12 || 12) + (game.left ? ':00' : ':55')
  const count = game.left === 1 ? '1 question left' : game.left + ' questions left'
  return `<div class="clock ${game.left <= 1 ? 'late' : ''}">
    ${img('watch')}<div><strong>${time} <small>${hour < 12 ? 'AM' : 'PM'}</small></strong>
    <span>${game.left ? count : 'Last call'}</span></div></div>
    <button class="journal" data-action="book">${img('journal')}Casebook ${key('N')}</button>`
}

function portrait(game: Investigation, who: Suspect) {
  const { heard, asked } = evidenceFor(game.flags, who)
  const status = asked ? 'All questions asked' : 'Alibi heard'
  return `${img(who, 'face')}
    <span class="caption"><strong>${esc(names[who])}</strong>
      <small>${esc(theme.suspects[who].role)}</small></span>
    ${img('frame', 'frame')}
    ${heard && game.get().id === scene.lounge ? `<span class="ribbon" aria-label="${status}" title="${status}">${asked ? '✓✓' : '✓'}</span>` : ''}`
}

function bagCard(game: Investigation, bag: Bag) {
  const searchedBy = suspects.find(who => evidenceFor(game.flags, who).asked && game.checkedBy(who) === bag)
  return `${img(bag, 'object')}<span class="caption"><strong>${esc(names[bag])}</strong>
    <small>${searchedBy ? first(searchedBy) + ' checked' : 'No statement'}</small></span>${img('frame', 'frame')}`
}

function spread(game: Investigation, options: readonly Target[], selected: number) {
  const luggage = game.get().id === scene.luggage
  return `<div class="spread" role="group" aria-label="${luggage ? 'Luggage' : 'Suspects'}">
    ${options.map((id, i) => `<button data-pick="${i}" class="card" aria-pressed="${selected === i}">
      ${luggage ? bagCard(game, id as Bag) : portrait(game, id as Suspect)}
      <span class="number">${i + 1}</span></button>`).join('')}
    </div>`
}

function callToAction(game: Investigation, index: number) {
  const { id } = game.get()
  const who = suspects[index]
  if (id === scene.luggage) return 'Search ' + esc(names[bags[index]].toLowerCase())
  if (id === scene.accuse) return 'Accuse ' + first(who)
  return lens + (game.heard.includes(who) ? 'Revisit ' : 'Question ') + first(who)
}

export function confirmation(game: Investigation, selected: number) {
  const canAccuse = game.get().id === scene.lounge && game.heard.length === 3
  return button('confirm', callToAction(game, selected), '↵', canAccuse ? '' : 'gold')
}

function board(game: Investigation, selected: number) {
  const { id, title } = game.get()
  const home = id === scene.lounge
  const luggage = id === scene.luggage
  const complete = game.heard.length === 3
  const instruction = luggage ? `You suspect ${esc(names[game.flags.accused as Suspect])}. You have time for one search.`
    : !home ? esc(game.lines().rule) : !complete ? esc(game.lines().goal)
    : game.left ? 'Compare alibis in your casebook. You can still ask about luggage.'
    : 'Last call. Check your casebook and name the thief before dawn.'
  const buttons = home ? (complete ? button('accuse', 'Make an accusation', 'A', 'gold') : '')
    : button('back', luggage ? 'Change suspect' : 'Back to suspects', 'Esc')
  return `<div class="headline">
      ${crest}
      <h1>${esc(title)}</h1>
      <p>${instruction}</p>
    </div>
    ${spread(game, luggage ? bags : suspects, selected)}
    <div class="commands">
      <div class="actions" aria-live="polite">${buttons}${confirmation(game, selected)}</div>
      <div class="hint">
      <span class="focus-tip">${key('Tab')} for keyboard or click a card</span>
      <span class="active-keys">${key('←')}${key('→')} <span>Choose ${luggage ? 'a bag' : 'a suspect'}</span></span>
      <b>◆</b> <span>${home ? game.heard.length + ' of 3 questioned' : luggage ? 'Final decision' : 'Compare alibis'}</span></div>
    </div>`
}

function interview(game: Investigation) {
  const who = game.get().roleIds[0] as Suspect
  const person = theme.suspects[who]
  const luggage = game.get().id === scene.search(who)
  const evidence = luggage ? game.checkedBy(who) : person.exhibit
  const title = luggage ? game.get().title : theme.exhibits[person.exhibit as keyof typeof theme.exhibits]
  const { question, alibi, exhibit, reply, note, confront, reaction } = game.lines()
  const canAsk = game.choices.some(c => c.id === 'press')
  const source = sourceOf(who)
  const showing = theme.suspects[source].exhibit as keyof typeof theme.exhibits
  const price = game.heard.includes(source)
    ? 'Show the ' + esc(theme.exhibits[showing].toLowerCase()) + ' as you ask. Costs one question.'
    : 'A follow-up costs one question. Only the thief lies.'
  const goBack = button('back', 'Back to suspects', '↵', canAsk ? '' : 'gold')
  return `<section class="conversation">
    <div class="card portrait">${portrait(game, who)}</div>
    <div class="dialogue panel">
      <div class="speaker">${esc(names.hero)}</div>
      <p class="question">${esc(question ?? confront)}</p>
      <blockquote>“${esc(alibi ?? reply)}”</blockquote>
      <div class="exhibit">
        ${img(evidence)}<div>
          <div class="eyebrow">${luggage ? 'Claims ' + esc(title.toLowerCase()) + ' is clear' : 'Evidence · ' + esc(title)}</div>
          <p>${esc(exhibit ?? reaction ?? note)}</p>
        </div>
      </div>
      <div class="actions">${goBack}${canAsk ? button('press', 'Ask about luggage', 'L', 'gold') : ''}</div>
      <div class="tip">${canAsk ? price :
        luggage ? esc(words(theme.twist)) : evidenceFor(game.flags, who).asked ? 'Both answers are in your casebook.' :
        game.left ? 'Save the remaining time for first interviews.' : 'No questions left. Return to the suspects to make your accusation.'}</div>
    </div>
  </section>`
}

function ending(game: Investigation, solved: number) {
  const { id, title, roleIds } = game.get()
  const thief = roleIds[0] as Suspect
  const caught = id === scene.solved || id === scene.missed
  const found = id === scene.solved || id === scene.rescued
  const { result, reveal, stash, confession, echo, echo2 } = game.lines()
  return `<section class="resolution panel ${caught && found ? 'win' : 'loss'}">
    <div class="culprit ${caught ? 'caught' : 'escaped'}">
      ${img(caught ? thief + '-caught' : thief)}
      <span class="stamp">${caught ? 'Caught' : 'At large'}</span>
      ${found ? img('sapphire', 'recovered') : ''}
    </div>
    <div class="eyebrow">${esc(names[thief])} · The thief</div>
    <h1>${esc(title)}</h1>
    <p class="result">${esc(result)}</p>
    <div class="summary">${esc(reveal)} ${esc(stash)}</div>
    <p class="afterword">${esc(confession ?? echo ?? echo2)}</p>
    <div class="actions">${button('retry', 'Replay', 'R')}${theme.variants.length > 1 ? button('next', 'New twist', '↵', 'gold') : ''}</div>
    ${solved && theme.variants.length > 1 ? `<div class="tip">Cases solved ${solved} of ${theme.variants.length}</div>` : ''}
  </section>`
}

export function page(game: Investigation, selected: number, solved = 0) {
  if (game.get().ending) return ending(game, solved)
  if ([scene.lounge, scene.accuse, scene.luggage].includes(game.get().id)) return board(game, selected)
  return interview(game)
}

export function entries(game: Investigation, paired = false) {
  function alibi(who: Suspect) {
    const { heard, asked } = evidenceFor(game.flags, who)
    const claim = heard ? words(theme.suspects[who].claim) : 'Yet to be questioned.'
    const search = asked ? '“No jewel in the ' + game.get(scene.search(who)).title.toLowerCase() + '.”' : ''
    return `${img(who)}<div><strong>${esc(names[who])}</strong><p>${esc(claim)}</p>
      ${search ? `<em>${esc(search)}</em>` : ''}</div>`
  }
  function record(who: Suspect) {
    const kind = theme.suspects[who].exhibit as keyof typeof theme.exhibits
    const clue = game.get(scene.interview(who)).lines.find(l => l.id === 'exhibit')!
    return `${img(kind)}<div><strong>${esc(theme.exhibits[kind])}</strong><p>${esc(clue.text)}</p></div>`
  }
  // Only arrange evidence already in hand. Deciding if it clears someone is up to the player.
  if (paired && game.heard.length === 3) {
    return `<ul class="pairs">${suspects.map(who => `<li>
      <div>${alibi(who)}</div><i aria-hidden="true"></i>
      <div class="records">${record(sourceOf(who))}</div>
    </li>`).join('')}</ul>`
  }
  const alibis = suspects.map(who => `<li>${alibi(who)}</li>`).join('')
  const records = game.heard.map(who => `<li>${record(who)}</li>`).join('')
  return `<div class="columns">
    <section><h3>Alibis</h3><ul>${alibis}</ul></section>
    <section class="records"><h3>Evidence</h3>
      ${records ? `<ul>${records}</ul>` : '<p class="empty">Question a suspect to collect your first piece of evidence.</p>'}
    </section>
  </div>`
}

export function notebook(game: Investigation) {
  const compare = game.heard.length === 3
    ? `<button data-action="compare" class="compare" aria-pressed="false" aria-controls="entries">${lens} Compare alibis ${key('C')}</button>`
    : ''
  return `<article>
    <button data-action="book" class="close" aria-label="Close casebook">×</button>
    <div class="eyebrow">${esc(names.hero)}</div>
    <h2 id="book-title">Casebook</h2>
    <p class="brief">${esc(words(theme.brief))}</p>
    ${compare}
    <div id="entries" aria-live="polite">${entries(game)}</div>
    <p class="rule">${esc(words(theme.twist))}</p>
    <button class="return" data-action="book">Return ${key('Esc')}</button>
  </article>`
}
