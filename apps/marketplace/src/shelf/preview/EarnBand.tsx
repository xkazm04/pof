/* eslint-disable @next/next/no-img-element -- static export (images.unoptimized); art is pre-sized by scripts/import-art.mjs */
// Stage B, below the first collection: how a game gets onto this page at all (prototype market.js `earnBand`).
import { EARNED } from '../content/copy';
import { Icon } from '../icons';
import { cssVars, StatusMark } from '../parts';

export function EarnBand({ sampleId }: { sampleId: string }) {
  return (
    <section className="moves earn" aria-labelledby="earn-h">
      <div className="chapter-title">
        <h2 id="earn-h">How a game earns its place</h2>
        <StatusMark status="build" />
      </div>
      <ol>
        {EARNED.map((m, i) => (
          <li key={m.title} data-reveal style={cssVars({ '--i': i })}>
            <span className="move-art">
              <img src={`/art/shelf/${m.img}-s.webp`} alt="" loading="lazy" />
              <b>{i + 1}</b>
            </span>
            <h3>{m.title}</h3>
            <p>{m.body}</p>
          </li>
        ))}
      </ol>
      <p className="fine-print">
        <button type="button" className="secondary" data-act={`cert:${sampleId}`}>
          <Icon name="seal" size={18} />
          Open a sample certificate
        </button>
        <span>The nine games above are samples. Certification is in development.</span>
      </p>
    </section>
  );
}
