import base from './theme.json' with { type: 'json' }

export const ids = ['hero', 'scout', 'mage'] as const
export type Hero = typeof ids[number]
export type Place = keyof typeof base.tuning.targets
export type EndingId = keyof typeof base.twist.endings

export function loadTheme(preset = base.variant) {
  const variant = base.variants.find(v => v.id === preset)
  const tuning = { ...base.tuning, ...variant?.tuning }
  const palette = { ...base.palette, ...variant?.palette }
  const look = { ...base.look, ...variant?.look }
  function words(text: string) {
    return text.replace(/\{(\w+)\}/g, (original, key) =>
      base.names[key as keyof typeof base.names] ?? original)
  }
  const party = ids.map((id, i) => ({
    ...base.party[i], id, name: base.names[id], bonus: tuning.bonus[i],
    bio: words(base.party[i].bio),
  }))
  return { ...base, palette, party, tuning, look, variant: preset, words }
}

export type Theme = ReturnType<typeof loadTheme>
