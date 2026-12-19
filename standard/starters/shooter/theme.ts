import base from './theme.json' with { type: 'json' }

export type Theme = typeof base
export type Upgrade = Theme['upgrades'][number][number]
type Variant = { id: string, label: string } & {
  [K in 'hero' | 'names' | 'palette' | 'tuning' | 'twist' | 'goal']?: Partial<Theme[K]>
}

export function readTheme(source: Theme = base) {
  const variant: Variant | undefined = source.variants.find(item => item.id === source.variant)
  const palette = { ...source.palette, ...variant?.palette }
  const names = { ...source.names, ...variant?.names }
  const hero = { ...source.hero, ...variant?.hero }
  const tuning = { ...source.tuning, ...variant?.tuning }
  const twist = { ...source.twist, ...variant?.twist }
  const goal = { ...source.goal, ...variant?.goal }
  const objective = goal.objective
    .replaceAll('{waves}', String(source.waves.length))
    .replaceAll('{boss}', names.boss)
    .replaceAll('{hero}', names.hero)
  return { ...source, palette, names, hero, tuning, twist, goal, objective, setting: variant?.label ?? '' }
}

export type Config = ReturnType<typeof readTheme>
