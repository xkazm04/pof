// The genre scene's illustrative demos (prototype genres.js `sweepSvg`, `walkSvg`): a balance sweep for Web
// action and a story walk for Decision story. Deterministic (seeded), so the server renders them.

function sweepLine(amp: number, lift: number, wob: number): string {
  return Array.from({ length: 33 }, (_, i) => {
    const x = 10 + i * 9.4;
    const t = i / 32;
    const y = 104 - (lift + t * amp + Math.sin(t * 9 + wob) * 7 + (t > 0.78 ? (t - 0.78) * -40 : 0));
    return (i ? 'L' : 'M') + x.toFixed(1) + ' ' + Math.max(8, Math.min(108, y)).toFixed(1);
  }).join('');
}

/** Five ghost tunings from the prototype's seeded generator (one draw per value, in its order). */
function sweepGhosts(seed: number): string[] {
  let s = seed;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  return Array.from({ length: 5 }, () => sweepLine(60 + rnd() * 40, 6 + rnd() * 18, rnd() * 6));
}

export function SweepDemo({ seed }: { seed: number }) {
  const ghosts = sweepGhosts(seed);
  const line = sweepLine;
  return (
    <svg className="demo sweep" viewBox="0 0 320 118" role="img" aria-label="Illustration of a balance sweep: several difficulty curves for one run, with one of them kept.">
      <path d="M10 108H312M10 8V108" className="sw-axis" />
      <path d="M10 46H312" className="sw-band" />
      <path d="M10 26H312" className="sw-band" />
      {ghosts.map((d, i) => (
        <path key={i} d={d} className="sw-ghost" />
      ))}
      <path d={line(74, 10, 1.3)} className="sw-kept" pathLength={1} />
      <line x1="10" y1="8" x2="10" y2="108" className="sw-head" />
    </svg>
  );
}

const N: readonly (readonly [number, number])[] = [[20, 60], [92, 28], [92, 92], [166, 14], [166, 60], [166, 106], [240, 38], [240, 92], [300, 60]];
const E: readonly (readonly [number, number])[] = [[0, 1], [0, 2], [1, 3], [1, 4], [2, 4], [2, 5], [3, 6], [4, 6], [4, 7], [6, 8], [7, 8]];

export function WalkDemo() {
  return (
    <svg className="demo walk" viewBox="0 0 320 120" role="img" aria-label="Illustration of a story walk: nine scenes, every branch followed, one dead end found and reconnected.">
      {E.map(([a, b]) => {
        const [ax, ay] = N[a]!;
        const [bx, by] = N[b]!;
        const mx = (ax + bx) / 2;
        return <path key={`${a}-${b}`} d={`M${ax} ${ay}C${mx} ${ay} ${mx} ${by} ${bx} ${by}`} className="wk-edge" />;
      })}
      <path d="M166 106C210 106 210 92 240 92" className="wk-fix" pathLength={1} />
      {N.map(([x, y], i) => (
        <rect key={i} x={x - 9} y={y - 9} width="18" height="18" className={`wk-node ${i === 5 ? 'wk-dead' : ''} ${i === 8 ? 'wk-end' : ''}`} />
      ))}
      <text x="166" y="110" className="wk-bang" textAnchor="middle">
        !
      </text>
      <circle r="6" className="wk-walker" cx="20" cy="60" />
    </svg>
  );
}
