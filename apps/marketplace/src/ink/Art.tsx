// One drawing of Ink to Life, as the prototype's repeated <picture> block: the small file (`-s`) on phones and
// short landscape screens, the large file elsewhere. Every image is lazy and async unless it is on the first
// screen; the chapter strip uses the `-t` thumbnails (320 px) instead of the full drawings.

/** The prototype's media switch for the small drawings (print.css uses the same query for --arm). */
export const SMALL_ART = '(max-width: 700px), (max-width: 1000px) and (max-height: 500px)';

/** Intrinsic size of each large drawing under /art/ink/ (the `-s` and `-t` files keep the aspect ratio). */
const SIZE = {
  bolt: [505, 770],
  book: [620, 660],
  camera: [640, 460],
  castle: [1402, 1122],
  cat: [1402, 1122],
  cloud: [1350, 450],
  crate: [1050, 474],
  crown: [629, 606],
  die: [305, 313],
  'dragon-draft': [622, 625],
  'dragon-model': [622, 627],
  dragon: [1402, 1122],
  'fire-draft': [622, 625],
  'fire-model': [622, 627],
  firesong: [1536, 1024],
  hub: [619, 624],
  ink: [320, 344],
  keeper: [640, 404],
  key: [466, 1024],
  knight: [1120, 1120],
  laptop: [1480, 987],
  lid: [1050, 226],
  mech: [506, 780],
  pad: [390, 355],
  phones: [1032, 1024],
  plan: [620, 620],
  player: [1402, 1122],
  scroll: [1000, 595],
  signpost: [900, 782],
  studio: [620, 594],
  swipe: [1850, 617],
  wings: [520, 1024],
} as const satisfies Record<string, readonly [number, number]>;

export type InkArt = keyof typeof SIZE;
/** Drawings that have a `-t` thumbnail (the chapter strip). */
export type ThumbArt = 'cat' | 'castle' | 'dragon' | 'firesong' | 'knight' | 'laptop' | 'player';

interface ArtProps {
  name: InkArt;
  className?: string;
  /** `high`: the first-screen hero (fetchpriority high). `eager`: also on the first screen. Default lazy. */
  load?: 'high' | 'eager' | 'lazy';
  /** The prototype's alt text where it had one (only the no-script prints). */
  alt?: string;
}

export function Art({ name, className, load = 'lazy', alt = '' }: ArtProps) {
  const [w, h] = SIZE[name];
  return (
    <picture className={className} data-art={name}>
      <source media={SMALL_ART} srcSet={`/art/ink/${name}-s.webp`} />
      <img
        src={`/art/ink/${name}.webp`}
        alt={alt}
        width={w}
        height={h}
        decoding="async"
        {...(load === 'high' ? { fetchPriority: 'high' as const } : load === 'lazy' ? { loading: 'lazy' as const } : {})}
      />
    </picture>
  );
}

/**
 * A chapter-strip thumbnail: the 320 px `-t` file on every screen (it is shown about 70-190 px wide). On the
 * first screen, so eager, except `lazy` ones (the phoenix, hidden until it is cast).
 */
export function Thumb({ name, className, lazy }: { name: ThumbArt; className?: string; lazy?: boolean }) {
  const [w, h] = SIZE[name];
  return (
    <picture className={className} data-thumb={name}>
      <img src={`/art/ink/${name}-t.webp`} alt="" width={320} height={Math.round((320 * h) / w)} decoding="async" {...(lazy ? { loading: 'lazy' as const } : {})} />
    </picture>
  );
}
