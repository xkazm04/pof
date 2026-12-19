import base from './theme.json' with { type: 'json' }

// Keep optional overrides optional even if the player removes all but one kit.
interface Kit {
  id: string
  label: string
  names?: Partial<typeof base.names>
  palette?: Partial<typeof base.palette>
  tuning?: Partial<typeof base.tuning>
  twist?: Partial<typeof base.twist>
}

export const variants: Kit[] = base.variants
export type Attack = 'burst' | 'missile' | 'beam' | 'crossfire'

// A preset only overrides the keys it names. The first, empty preset uses the base values.
export function loadTheme(id: string = base.variant) {
  const kit = variants.find(v => v.id === id)
  const names = { ...base.names, ...kit?.names }
  const palette = { ...base.palette, ...kit?.palette }
  const tuning = { ...base.tuning, ...kit?.tuning }
  const twist = { ...base.twist, ...kit?.twist }
  const objective = base.goal.objective.replaceAll('{rival}', names.rival)
    .replaceAll('{hero}', names.hero).replaceAll('{seconds}', String(tuning.seconds))
  return {
    id: kit?.id ?? 'standard', names, palette, tuning, twist,
    goal: { ...base.goal, objective }, attacks: base.attacks,
  }
}

export type Theme = ReturnType<typeof loadTheme>
export const color = (hex: string) => Number.parseInt(hex.slice(1), 16)
