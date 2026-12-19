import base from './theme.json' with { type: 'json' }

export type Palette = typeof base.palette
export type Rules = typeof base.tuning
export type Twist = typeof base.twist
interface Variant {
  id: string
  label: string
  palette?: Partial<Palette>
  tuning?: Partial<Rules>
  twist?: Partial<Twist>
}

export const variants: Variant[] = base.variants
export const names = base.names

export function themeFor(id = base.variant) {
  const v = variants.find(option => option.id === id) ?? variants[0]
  return {
    id: v?.id ?? '',
    label: v?.label ?? names.game,
    palette: { ...base.palette, ...v?.palette },
    tuning: { ...base.tuning, ...v?.tuning },
    twist: { ...base.twist, ...v?.twist },
  }
}

export type Theme = ReturnType<typeof themeFor>
