// Single-color field marks inherit the corresponding theme ink.
const marks = {
  mountain: `<circle cx="31" cy="12" r="9" fill="var(--accent)"/>
    <path d="M0 33 12 16l2.8 3.2L24 4l8.4 14 4.7-5 13 20-12.6-12.6-3 3.6 3.2 6.4L24 11l-2.7 8-2.4-1-8 12 1-7z"/>
    <path d="m15 32 9-12 8.6 12-9-6-2 2-1.6-.6z"/>`,
  food: `<path d="M6 22c1-8.6 10-19.5 26-19.7 1.7 15.8-7.5 25-18 25.5l-3.1-1L24 10C14.3 17.5 9.4 23.8 5.3 33l-3.1-1.4z"/>`,
  warmth: `<path d="M16 1C19 11 4 14 6 24c.9 5.4 4.9 8.1 9.7 9.1-4.1-4.5-2.2-8.7 3.4-14.4-.7 5.7 7 8.3 1.7 14.4 13-3.6 12.6-15.5 6-22.9.4 3.4-1 5.2-2.6 6.8C25 8.2 21.3 4.3 16 1Z"/>`,
  morale: `<path d="M18 32 4.9 19C-4 9.8 8.7-2 18 7.8 27.1-2 40.3 9.8 31.1 19z"/>`,
  journal: `<path d="M4 5.5C9.4 4 14 4.5 18 7c4-2.5 8.6-3 14-1.5v23C26 27 22 27.6 18 30c-4-2.4-8-3-14-1.5zM18 7v23M8 11q3-1 6 .5M8 16q3-1 6 .5M8 21q3-1 6 .5M22 11.5q3-1.5 6-.5M22 16.5q3-1.5 6-.5"/>`,
  help: `<circle cx="18" cy="18" r="14"/><path d="M13.5 13.3c.4-6.2 10.1-5.3 9 .6-.4 3.2-4.5 3.2-4.5 7M18 26.4v.1" stroke-width="2.9"/>`,
  close: `<path d="M8 8l20 20M28 8 8 28"/>`,
  sun: `<circle cx="18" cy="18" r="8" fill="currentColor" stroke="none"/><path d="M18 2v4m0 24v4M2 18h4m24 0h4M6.7 6.7l2.8 2.8m17 17 2.8 2.8m0-22.6-2.8 2.8m-17 17-2.8 2.8"/>`,
  moon: `<path d="M16 2a16 16 0 1 0 18 21C22 28 11 16 16 2ZM25 5l1.5 4.5L31 11l-4.5 1.5L25 17l-1.5-4.5L19 11l4.5-1.5z"/>`,
  mouse: `<rect x="7" y="2" width="22" height="32" rx="11"/><path d="M18 9v5"/>`,
  warning: `<path d="M18 2 35 32H1z" fill="currentColor" stroke="none"/><path d="M18 12v9m0 5v.1" stroke="var(--background)" stroke-width="3"/>`,
  replay: `<path d="M4 5v10h10M4 15a14 14 0 1 1 1.4 10" stroke-width="3"/>`,
}

export type SymbolName = keyof typeof marks
export function symbol(name: SymbolName) {
  const solid = ['mountain', 'morale', 'food', 'warmth', 'moon'].includes(name)
  const paint = solid ? 'fill="currentColor"' :
    'fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"'
  return `<svg aria-hidden="true" viewBox="0 0 ${name === 'mountain' ? 50 : 36} 36" ${paint}>${marks[name]}</svg>`
}
