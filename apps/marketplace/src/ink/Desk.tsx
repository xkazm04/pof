// The desk: lettering and controls laid over the drawing, one overlay per scene that has one (`data-at`), outside
// the moving layers. Markup as in the prototype; the quest (9) and story-decision (10) blueprints are new and
// follow the boss and equipment blueprints. Providers and their status come from FACTS.
import type { ReactNode } from 'react';
import { FACTS, STATUS_LABEL, type Provider } from '@m/content/facts';
import { Art, type InkArt } from './Art';
import { CHOICE_STAGES, QUEST_STAGES } from './Copy';
import { Passed, Voice } from './marks';

const status = (list: readonly Provider[], prefix: string) => {
  const p = list.find((x) => x.name.startsWith(prefix));
  if (!p) throw new Error(`no provider ${prefix} in FACTS`);
  return STATUS_LABEL[p.status];
};

function Relic() {
  return (
    <>
      <Art name="crown" className="crown" />
      <Art name="key" className="key" />
    </>
  );
}
function Guardian({ draft }: { draft?: 'draft' | 'model' }) {
  return draft ? (
    <>
      <Art name={`dragon-${draft}`} className="dragon" />
      <Art name={`fire-${draft}`} className="phoenix" />
    </>
  ) : (
    <>
      <Art name="dragon" className="dragon" />
      <Art name="firesong" className="phoenix" />
    </>
  );
}
function Shields() {
  return (
    <>
      <Art name="bolt" className="bolt" />
      <Art name="wings" className="wings" />
      <Art name="mech" className="mech" />
    </>
  );
}

function Module({ n, label, children }: { n: number; label: string; children: ReactNode }) {
  return (
    <button className={`module mod${n}`} data-node={n} aria-label={`Stage ${n + 1}, ${label}`} aria-pressed="false">
      <i>{n + 1}</i>
      <span className="sketch">{children}</span>
      <b>{label}</b>
    </button>
  );
}

function Blueprint({ at, center, children }: { at: number; center?: InkArt; children: ReactNode }) {
  return (
    <div className="scene blueprint" data-at={at} hidden>
      <svg className="full" viewBox="0 0 1000 800" aria-hidden="true">
        <path id={`line${at}`} d="M132 135 H868 Q971 135 971 244V551Q971 665 868 665H132" pathLength={1} />
        <use href={`#line${at}`} pathLength={1} />
      </svg>
      {center ? (
        <div className="centerpiece" aria-hidden="true">
          <Art name={center} />
        </div>
      ) : null}
      {children}
      <div className="callout" role="region" aria-live="polite" hidden>
        <div className="detail-art" aria-hidden="true"></div>
        <button className="close-tip" aria-label="Back to blueprint">
          <svg aria-hidden="true">
            <use href="#close" />
          </svg>
        </button>
        <h3></h3>
        <p></p>
      </div>
    </div>
  );
}

function Choose({ at, portrait, q, id, kind, options }: { at: number; portrait: ReactNode; q: string; id: string; kind: 'relic' | 'beast' | 'move'; options: readonly [string, string][] }) {
  return (
    <div className="scene choose" data-at={at} hidden>
      <div className="portrait">{portrait}</div>
      <div className="casting">
        <h3 id={id}>{q}</h3>
        <div className="options" role="group" aria-labelledby={id}>
          {options.map(([value, label], i) => (
            <button key={value} {...{ [`data-${kind}`]: value }} aria-pressed={i === 0 ? 'true' : 'false'}>
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Desk() {
  const img = FACTS.imageProviders;
  const snd = FACTS.audioProviders;
  return (
    <div className="desk">
      <div className="scene unpack" data-at="1" hidden>
        <button data-mode="craft" aria-pressed="false">
          Know-how
        </button>
        <button data-mode="hub" aria-pressed="false">
          Project hub
        </button>
        <button data-mode="full" aria-pressed="true">
          Full studio
        </button>
      </div>
      <Choose at={2} portrait={<Relic />} q="What lies in the vault?" id="relicQ" kind="relic" options={[['crown', 'Crown'], ['key', 'Key']]} />
      <Choose at={3} portrait={<Guardian />} q="Who guards the castle?" id="beastQ" kind="beast" options={[['dragon', 'Dragon'], ['phoenix', 'Phoenix']]} />
      <div className="scene proofs" data-at="4" hidden>
        <h3 className="ribbon">A fireproof shield with a red bolt</h3>
        <div className="proof-row">
          {(
            [
              ['bolt', 'Codex', status(img, 'Codex')],
              ['wings', 'Leonardo AI', status(img, 'Leonardo')],
              ['mech', 'Higgsfield', status(img, 'Higgsfield')],
            ] as const
          ).map(([tool, name, st], i) => (
            <button key={tool} className="proof" data-tool={tool} aria-pressed={i === 0 ? 'true' : 'false'}>
              <span className="image">
                <Art name={tool} />
                <Passed />
              </span>
              <b>{name}</b>
              <span className="availability">{st}</span>
            </button>
          ))}
        </div>
        <p className="fineprint">Illustrative samples</p>
      </div>
      <div className="scene tracks" data-at="5" hidden>
        <h3 className="ribbon">Sound the castle alarm</h3>
        <div className="tracks-row">
          <button data-audio="bells" aria-pressed="true" aria-label="Play and keep the ElevenLabs example">
            <b>ElevenLabs</b>
            <span className="availability">{status(snd, 'ElevenLabs')}</span>
            <Voice />
          </button>
          <button data-audio="horn" aria-pressed="false" aria-label="Play and keep the Codex example">
            <b>Codex</b>
            <span className="availability">{status(snd, 'Codex')}</span>
            <Voice />
          </button>
        </div>
        <p className="fineprint">Illustrative sound samples</p>
      </div>
      <Choose at={6} portrait={<Art name="knight" className="rider" />} q="How do you dodge?" id="moveQ" kind="move" options={[['vault', 'Double jump'], ['dash', 'Dash']]} />

      <Blueprint at={7}>
        <Module n={0} label="Lore & role"><Relic /></Module>
        <Module n={1} label="Art concept"><Guardian draft="draft" /></Module>
        <Module n={2} label="2D art"><Guardian /></Module>
        <Module n={3} label="3D & rig"><Guardian draft="model" /></Module>
        <Module n={4} label="Animation"><Guardian /></Module>
        <Module n={5} label="Voice acting"><Voice /></Module>
      </Blueprint>
      <Blueprint at={8}>
        <Module n={0} label="Brief"><Art name="book" /></Module>
        <Module n={1} label="Type & rarity"><Shields /></Module>
        <Module n={2} label="Affixes">
          <svg className="flame" viewBox="0 0 100 100">
            <path fill="var(--red)" stroke="black" strokeWidth="3" d="M47 95Q9 89 19 43Q19 60 30 55C20 34 56 26 40 4Q68 10 67 53Q77 48 73 32Q97 73 63 91Q78 69 54 53Q50 68 42 69Q35 59 38 55Q25 82 47 95Z" />
            <path d="M54 68Q78 89 53 94Q38 91 54 68Z" fill="var(--yellow)" stroke="black" strokeWidth="2" />
            <path d="M35 34L40 23L32 27L29 37ZM74 9L86 24L77 20Z" />
          </svg>
        </Module>
        <Module n={3} label="Material">
          <svg className="metal" viewBox="0 0 124 86" stroke="black" strokeWidth="2.5" strokeLinejoin="round">
            <g fill="white">
              <path d="M5 41L18 33L78 15L114 27L120 48L52 76L6 62Z" />
              <path d="M5 41L50 51L114 27M52 76L50 51" />
            </g>
            <path fill="var(--c-12120f)" d="M50 51L114 27L119 48L52 75Z" />
            <path fill="white" stroke="none" d="M56 51L77 43L63 68L54 71ZM80 42L83 41L68 66L65 67ZM99 35L114 30L101 53L85 59Z" />
            <path strokeWidth="1" d="M18 42l22 5M21 45l21 5M13 44l-2 15M16 46l-2 14M35 32L72 22M48 30L69 25M27 64l15 5M35 64l9 3" />
            <path d="M88 2Q88 21 107 21Q87 21 87 40Q87 21 69 21Q88 21 88 2" fill="var(--yellow)" />
          </svg>
        </Module>
        <Module n={4} label="Icon art"><Shields /></Module>
        <Module n={5} label="Test gate"><Art name="knight" className="rider" /></Module>
      </Blueprint>
      <Blueprint at={9} center="scroll">
        <Module n={0} label={QUEST_STAGES[0]}><Art name="plan" /></Module>
        <Module n={1} label={QUEST_STAGES[1]}><Art name="scroll" /></Module>
        <Module n={2} label={QUEST_STAGES[2]}><Art name="keeper" /></Module>
        <Module n={3} label={QUEST_STAGES[3]}><Relic /></Module>
        <Module n={4} label={QUEST_STAGES[4]}><Art name="book" /></Module>
        <Module n={5} label={QUEST_STAGES[5]}><Art name="knight" className="rider" /></Module>
      </Blueprint>
      <Blueprint at={10} center="signpost">
        <Module n={0} label={CHOICE_STAGES[0]}><Art name="castle" /></Module>
        <Module n={1} label={CHOICE_STAGES[1]}><Art name="signpost" /></Module>
        <Module n={2} label={CHOICE_STAGES[2]}><Relic /></Module>
        <Module n={3} label={CHOICE_STAGES[3]}><Art name="die" /></Module>
        <Module n={4} label={CHOICE_STAGES[4]}><Voice /></Module>
        <Module n={5} label={CHOICE_STAGES[5]}><Art name="camera" /></Module>
      </Blueprint>

      <div className="scene result" data-at="11" hidden>
        <span>Simulation</span>
        <b role="status">Fire blocked</b>
      </div>
      <div className="scene tree" data-at="12" hidden>
        <svg className="full" viewBox="0 0 1000 800" aria-hidden="true">
          <path pathLength={1} d="M160 430H304L444 225H852M304 430L444 609H852" />
          <path pathLength={1} d="M160 430H304L444 225H852" />
          <path pathLength={1} d="M160 430H304L444 609H852" />
        </svg>
        <div className="branch from">
          <Art name="knight" className="rider" />
          <b>At the gate</b>
        </div>
        <div className="branch top">
          <Guardian />
          <b>Fight</b>
        </div>
        <div className="branch low">
          <Art name="die" />
          <b>Negotiate</b>
        </div>
        <div className="branch end top">
          <Relic />
          <b>Vault opens</b>
          <Passed />
        </div>
        <div className="branch end low">
          <span>×</span>
          <b>Dead end</b>
        </div>
      </div>
      <div className="scene shipment" data-at="13" hidden>
        <b>Steam</b>
        <span>{STATUS_LABEL[FACTS.shipping.steam]}</span>
      </div>
      <div className="scene shipment" data-at="14" hidden>
        <b>Web</b>
        <span>{STATUS_LABEL[FACTS.shipping.webEngine]}</span>
      </div>
    </div>
  );
}
