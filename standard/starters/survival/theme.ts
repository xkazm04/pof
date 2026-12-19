import source from './theme.json'

export type Theme = typeof source
export const resources = ['food', 'warmth', 'morale'] as const
export type Resource = typeof resources[number]

// A preset can override just one number or color. An empty list is fine too.
type Variant = {
  id: string
  label: string
  palette?: Partial<Theme['palette']>
  tuning?: Partial<Theme['tuning']>
}
const variants: Variant[] = source.variants
export const modes = [
  { id: 'default', label: 'Standard' },
  ...variants.map(({ id, label }) => ({ id, label })),
]

const between = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, Math.round(value)))

export function readTheme(mode = 'default'): Theme {
  const change = variants.find(v => v.id === mode)
  const tuning = { ...source.tuning, ...change?.tuning }
  tuning.capacity = between(tuning.capacity, 4, 16)
  for (const key of resources) tuning[key] = between(tuning[key], 1, tuning.capacity)
  for (const key of ['gather', 'nightCost', 'blizzardCost', 'finalCost'] as const) {
    tuning[key] = between(tuning[key], 0, tuning.capacity)
  }
  const twist = { ...source.twist }
  twist.feedCost = between(twist.feedCost, 0, tuning.capacity)
  twist.trailBonus = between(twist.trailBonus, 0, 2)
  const goal = { ...source.goal, days: between(source.goal.days, 3, 5) }
  return { ...source, goal, tuning, twist, palette: { ...source.palette, ...change?.palette } }
}

export function personalize(text: string, theme: Theme) {
  const names: Record<string, string> = { ...theme.names, days: ['', '', '', 'three', 'four', 'five'][theme.goal.days] }
  return text.replace(/\{(\w+)\}/g, (token, key: string) => names[key] ?? token)
}
