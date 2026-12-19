import type defaults from './theme.json'

export type Theme = Omit<typeof defaults, 'variants'> & {
  variants: { id: string, label: string, palette?: Partial<typeof defaults.palette> }[]
}
export type Palette = Theme['palette']

export function resolveTheme(data: Theme) {
  const variant = data.variants.find(v => v.id === data.variant)
  return {
    ...data,
    palette: { ...data.palette, ...variant?.palette },
    light: variant?.label ?? data.variant
  }
}
export type Settings = ReturnType<typeof resolveTheme>

export function color(hex: string) {
  return parseInt(hex.slice(1), 16)
}
