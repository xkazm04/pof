import type { Run } from './run.ts'
import type { EndingId } from './theme.ts'
import { byId, equation, esc, portrait, signed } from './view.ts'

export type Page = 'rules' | 'journal'
export function openBook(run: Run, page: Page, found: ReadonlyMap<EndingId, string>) {
  const { theme, chapters } = run.adventure
  const max = theme.tuning.hearts
  const rules = page === 'rules'
  const endings = theme.twist.endings
  const album = !found.size ? '' : `
    <h3>Endings this session · ${found.size}/${Object.keys(endings).length}</h3>
    ${[...found].reverse().map(([id, art]) => `<details>
      <summary><img src="./art/${art}.webp" alt="">${esc(endings[id].title)}</summary>
      <p>${esc(theme.words(endings[id].text))}</p>
    </details>`).join('')}`
  const pages = rules ? `
    ${theme.variants.length < 2 ? '' : `
      <h3>Difficulty</h3>
      ${run.rolls.length ? '<b>' + esc(theme.variants.find(v => v.id === theme.variant)?.label ?? 'Custom') + '</b>' :
        `<div class="presets">${theme.variants.map((v, i) =>
          `<button data-do="season" data-index="${i}" aria-pressed="${v.id === theme.variant}">${esc(v.label)}</button>`
        ).join('')}</div>`}
      <p class="settings">${max} hearts · ${theme.tuning.luck} luck · ${theme.tuning.difficulty ? 'DC ' + signed(theme.tuning.difficulty) : 'Normal DC'}
      ${run.rolls.length ? '<br>Change difficulty before your first roll.' : ''}</p>`}
    <div class="rule"><img src="./art/shield.webp" alt="">
      <p>Tap a hero or press <b>1–3</b> to choose.
      ${theme.twist.repeatPenalty ? `A hero who leads twice in a row is tired (−${theme.twist.repeatPenalty}). Switch for a turn to recover.` : ''}</p>
    </div>
    <div class="rule"><img src="./art/die.webp" alt="">
      <p>Roll with <b>Space</b>. Die + skill must meet or beat the difficulty (DC). A 20 always wins. A 1 always misses.</p>
    </div>
    <div class="rule"><img src="./art/luck.webp" alt="">
      <p>Missed? Spend one luck to reroll with <b>R</b>, or lose a heart and press on. At the bell, a heart buys another try. Zero hearts ends the quest.</p>
    </div>
    <div class="rule"><img src="./art/journal.webp" alt="">
      <p><b>J</b> opens the journal. <b>Esc</b> closes the book. <b>Space</b> also continues and starts a fresh game after an ending.</p>
    </div>`
  : `
    ${album}
    ${!run.collection.length ? '' : `<h3>Allies &amp; treasures</h3>
      <div class="collection">${run.collection.map(item => `
        <div><img src="./art/token-${item.id}.webp" alt="">
          <span><b>${esc(item.label)}</b><br>+${item.bonus} to ${esc(item.name)} · ${esc(item.title)}</span>
        </div>`).join('')}</div>`}
    <h3>The party · ${run.hearts}/${max} hearts</h3>
    ${theme.party.map(p => `<div class="entry bio">
      ${portrait(p)}
      <div><b>${esc(p.name)}</b> · ${esc(p.role)} · ${esc(p.skill)} ${signed(p.bonus)}
      <p>${esc(p.bio)}</p></div>
    </div>`).join('')}
    <h3>Rolls · ${run.rolls.length}</h3>
    ${!run.rolls.length ? '<p>Your first roll will appear here.</p>' : ''}
    ${[...run.rolls].reverse().map(t => `<div class="entry">
      <b>${esc(chapters[t.place].title)}</b> · ${esc(theme.party[t.index].name)}
      ${t.reroll ? ' · Reroll' : ''}<br>
      ${esc(t.action)}<br>
      <span class="${t.ok ? 'ok' : 'fail'}">${t.ok ? 'Success' : 'Miss'} · ${equation(t)}</span>
      <p>${esc(t.text)}</p>
    </div>`).join('')}
    <small>Adventure seed ${run.rng.seed}</small>`
  byId('book').innerHTML = `
    <div class="book-head">
      <h2 id="book-title">${rules ? 'How to play' : 'Journal'}</h2>
      <button data-do="close" class="close" aria-label="Close">×</button>
    </div>
    <div class="book-pages" tabindex="0">
      ${!rules && run.phase === 'end' ? '' : `<h3>${esc(theme.words(theme.names.goal))}</h3>
      <p>${esc(theme.words(theme.names.peril))}</p>`}
      ${pages}
    </div>
    <div class="book-foot">
      <button data-do="${rules ? 'journal' : 'rules'}">${rules ? 'Journal' : 'How to play'}</button>
      <button data-do="close">Back to game</button>
    </div>`
  byId('veil').hidden = false
  byId('board').inert = true
  byId('book').focus()
}
