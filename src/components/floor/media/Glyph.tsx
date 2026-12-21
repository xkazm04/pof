/** The transport glyphs as drawn shapes: the text characters sit off-centre and change with the theme's font. */
const SHAPES = {
  play: <path d="M4.5 2.4v11.2L13.5 8z" />,
  pause: <path d="M3.6 2.6h3.2v10.8H3.6zM9.2 2.6h3.2v10.8H9.2z" />,
  retry: <path d="M8 2a6 6 0 1 0 5.7 7.9h-2A4.1 4.1 0 1 1 8 3.9c1 0 1.9.4 2.6 1L8.4 7H14V1.6l-2 2A6 6 0 0 0 8 2z" />,
} as const;

export function Glyph({ name, size = 14 }: { name: keyof typeof SHAPES; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">{SHAPES[name]}</svg>;
}
