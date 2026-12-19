import settings from './theme.json' with { type: 'json' }

export const preset = settings.variants.find(v => v.id === settings.variant) ?? settings.variants[0]
export const palette = { ...settings.palette, ...preset?.palette }
export const rules = { ...settings.tuning, ...preset?.tuning }
export const { names, story, goal, twist } = settings

/** Story text can refer to any named person, item or place in the theme. */
export function line(text: string): string {
  return text.replace(/\{(\w+)\}/g, (token, key: string) =>
    Object.hasOwn(names, key) ? names[key as keyof typeof names] : token)
}

export function paint(hex: string): number {
  return Number.parseInt(hex.slice(1), 16)
}
