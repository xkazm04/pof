/* The Crate's words, served as HTML: the prototype's index.html body, as JSX. A reader without script gets all six
   chapters as text (see NOSCRIPT_CSS); with script, story.ts shows each caption at its moment in the scroll.
   Statuses and numbers come from ./copy (which reads @m/content/facts). */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { STATUS_LABEL, type Status } from '@m/content/facts';
import { AgentPlain } from '@m/shelf/agent/AgentPlain';
import { NUM, STATUS, ST_CLASS } from './copy';
import { PHONE_PATH } from './deviceSplit';

/** `<em class="st dev">In development</em>` */
function St({ s }: { s: Status }) {
  return <em className={`st ${ST_CLASS[s]}`}>{STATUS_LABEL[s]}</em>;
}

function Count({ n, children }: { n: ReactNode; children: ReactNode }) {
  return <p className="count"><b>{n}</b> of 6 <span>{children}</span></p>;
}

const MODES = [['m1', 'Know-how'], ['m2', 'Project hub'], ['m3', 'Full studio']] as const;
function ModeTabs({ at }: { at: string }) {
  return (
    <p className="tabs" aria-label="Three sizes of Poof">
      {MODES.map(([id, name]) => <a key={id} href={`#${id}`} data-go={id} aria-current={id === at ? true : undefined}>{name}</a>)}
    </p>
  );
}
const PARTS = [['lore', 'Lore'], ['cast', 'Cast'], ['art', 'Art'], ['aud', 'Sound'], ['sys', 'Systems']] as const;
function PartTabs({ at }: { at: string }) {
  return (
    <p className="tabs five" aria-label="Five parts of the plan">
      {PARTS.map(([id, name]) => <a key={id} href={`#${id}`} data-go={id} aria-current={id === at ? true : undefined}>{name}</a>)}
    </p>
  );
}
const NEEDS = [['boss', 'Boss'], ['sword', 'Sword'], ['quest', 'Quest'], ['choice', 'Choice']] as const;
function NeedTabs({ at }: { at: string }) {
  return (
    <p className="tabs" aria-label="Things you might need">
      {NEEDS.map(([id, name]) => <a key={id} href={`#${id}`} data-go={id} aria-current={id === at ? true : undefined}>{name}</a>)}
    </p>
  );
}
function Pick({ kind, q, options, children }: { kind: string; q: string; options: readonly string[]; children: ReactNode }) {
  const qid = `q-${kind}`;
  return (
    <div className="pick" data-kind={kind}>
      <p className="q" id={qid}>{q}</p>
      <div role="radiogroup" aria-labelledby={qid}>
        {options.map((o, i) => <button key={o} type="button" role="radio" aria-checked={i === 0 ? 'true' : 'false'} tabIndex={i === 0 ? undefined : -1}>{o}</button>)}
      </div>
      <p className="answer" aria-live="polite">{children}</p>
    </div>
  );
}

/** The six chapters, the pinned balloons and tags, the chapter rail. `stage` is the client mount for the picture. */
export function CrateMarkup({ stage }: { stage: ReactNode }) {
  return (
    <>
      <a className="skip" href="#agent">Skip the story and take Poof to your agent</a>

      {/* the picture: one canvas, fixed, full viewport (created by the client mount) */}
      {stage}
      <div id="veil" aria-hidden="true"><b>WHAT <i>POOF</i> DOES</b></div>

      <div id="ui">
        <header className="mast">
          <a className="brand" href="#top" data-top aria-label="Poof, back to the start">
            {/* eslint-disable-next-line @next/next/no-img-element -- the prototype's inline SVG wordmark, static export */}
            <img src="/art/poof.svg" alt="" width={248} height={104} />
          </a>
          <Link prefetch={false} className="phonev" href="/">Poof home</Link>
          <a className="phonev" href={PHONE_PATH}>Phone version</a>
          <button id="motion" type="button" aria-pressed="true"><i aria-hidden="true" /><span>Motion <span id="motion-is" aria-hidden="true">on</span></span></button>
          <a className="btn small" href="#agent">Start with an agent</a>
        </header>

        <p id="place" className="vh" role="status" />
        <main>
          <section className="cap title on" data-cap="title">
            <h1 className="vh">What Poof does</h1>
            <p className="lede"><span>You direct. AI agents build. Poof is the game studio on your own machine.</span></p>
            {/* the opening is readable before any script or art; story.ts swaps the line when the picture is in */}
            <p className="cue" id="loading" role="status"><span>Loading the picture</span></p>
            <p className="cue" id="scroll-cue" hidden><span>Scroll to open the crate</span><i aria-hidden="true" /></p>
          </section>

          <article className="cap f1" data-cap="1">
            <Count n="1">Start</Count>
            <h2><span>Your agent</span> <span>unpacks it</span></h2>
            <ul>
              <li data-at="13"><St s={STATUS.newGame} />Tell your AI coding agent (such as Claude Code or OpenAI Codex) to start your game. It opens one of {NUM.starters} small games for you to play and change.</li>
              <li data-at="15"><St s={STATUS.start} />Already have a game? Your agent brings it in, starts Poof and connects the tools.</li>
              <li data-at="17"><St s={STATUS.start} />You choose how much to unpack.</li>
            </ul>
          </article>
          <article className="cap f1 mode" data-cap="m1">
            <Count n="1">Start</Count>
            <h2><span>Know-how</span></h2>
            <dl><div><dt>For you if</dt><dd>you are already making a game in your own engine.</dd></div><div><dt>You get <St s={STATUS.knowHow} /></dt><dd>an agent that knows how games are made: {NUM.craftSubjects} subjects, from combat to sound.</dd></div><div><dt>You need</dt><dd>your agent. No new screens, nothing left running.</dd></div></dl>
            <ModeTabs at="m1" />
          </article>
          <article className="cap f1 mode" data-cap="m2">
            <Count n="1">Start</Count>
            <h2><span>Project hub</span></h2>
            <dl><div><dt>For you if</dt><dd>you would rather talk than click.</dd></div><div><dt>You get <St s={STATUS.projectHub} /></dt><dd>an agent that keeps your whole project in mind: decisions, problems, history.</dd></div><div><dt>You need</dt><dd>your agent, and a small helper running on your computer.</dd></div></dl>
            <ModeTabs at="m2" />
          </article>
          <article className="cap f1 mode" data-cap="m3">
            <Count n="1">Start</Count>
            <h2><span>Full studio</span></h2>
            <dl><div><dt>For you if</dt><dd>you want to watch your game as it grows.</dd></div><div><dt>You get <St s={STATUS.fullStudio} /></dt><dd>all of that, plus screens for the plan, the steps and every drawing.</dd></div><div><dt>You need</dt><dd>your agent, and Poof open on your computer.</dd></div></dl>
            <ModeTabs at="m3" />
          </article>
          <article className="cap f2" data-cap="2">
            <Count n="2">Understanding the game</Count>
            <h2><span>The crate</span> <span>is the plan</span></h2>
            <ul>
              <li data-at="58.5"><St s={STATUS.understanding} />Your whole game in one drawing: {NUM.statusDecisions} decisions in {NUM.decisionAreas} areas.</li>
              <li data-at="60.5"><St s={STATUS.understanding} />Already started? The agent fills it in from your own files and shows its sources.</li>
            </ul>
          </article>
          <article className="cap f2" data-cap="lore">
            <Count n="2">Understanding the game</Count>
            <h2><span>Lore</span></h2>
            <PartTabs at="lore" />
            <ul>
              <li data-at="70"><St s={STATUS.understanding} />Decide why your world is the way it is. Everything else grows from there.</li>
              <li data-at="73"><St s={STATUS.storyWalk} />Every story map is checked for dead ends.</li>
            </ul>
          </article>
          <article className="cap f2" data-cap="cast">
            <Count n="2">Understanding the game</Count>
            <h2><span>Cast</span> <span>and world</span></h2>
            <PartTabs at="cast" />
            <Pick kind="hero" q="Who is the hero?" options={['Skater', 'Witch', 'Knight']}>Pick one. They stay with you to the last page.</Pick>
            <ul>
              <li data-at="84"><St s={STATUS.castSheets} />Character sheets that give the whole cast one look.</li>
            </ul>
          </article>
          <article className="cap f2" data-cap="art">
            <Count n="2">Understanding the game</Count>
            <h2><span>Art style</span></h2>
            <PartTabs at="art" />
            <Pick kind="art" q="Same request, three tools" options={['Codex', 'Higgsfield', 'Leonardo AI']}><St s={STATUS.compare} />Keep the one that feels like your game.</Pick>
            <ul>
              <li data-at="100"><St s={STATUS.provenance} />Every picture remembers which service and model made it.</li>
            </ul>
            <p className="fine" data-at="102">All three were drawn for this page.</p>
          </article>
          <article className="cap f2" data-cap="aud">
            <Count n="2">Understanding the game</Count>
            <h2><span>Sound</span></h2>
            <PartTabs at="aud" />
            <Pick kind="aud" q="Same tune, two tools" options={['ElevenLabs', 'Codex']}><St s={STATUS.compare} />Keep one, or mix them: voices from one, music from the other.</Pick>
            <ul>
              <li data-at="114"><St s={STATUS.elevenLabs} />Speech, sound effects and tools for music.</li>
              <li data-at="116.5"><St s={STATUS.voiceCast} />Voice casting for every character.</li>
            </ul>
            <p className="fine"><button type="button" id="listen">Play the tune</button> Written in code for this page.</p>
          </article>
          <article className="cap f2" data-cap="sys">
            <Count n="2">Understanding the game</Count>
            <h2><span>Systems</span> <span>and engine</span></h2>
            <PartTabs at="sys" />
            <ul>
              <li data-at="125.5"><St s={STATUS.engines} />Works with Godot and Unreal Engine 5.</li>
              <li data-at="127.5"><St s={STATUS.webEngine} />Poof has its own engine for browser games.</li>
              <li data-at="129.5"><St s={STATUS.simulators} />Combat and economy run in a simulator first.</li>
            </ul>
          </article>
          <article className="cap f3" data-cap="3">
            <Count n="3">Development process</Count>
            <h2><span>Say what</span> <span>you need</span></h2>
            <ul>
              <li data-at="147"><St s={STATUS.development} />One wish becomes a row of modules on a canvas.</li>
              <li data-at="149.5"><St s={STATUS.development} />Each module makes one thing, then passes it on.</li>
              <li data-at="151.5"><St s={STATUS.development} />A check stands between each one and the next.</li>
            </ul>
          </article>
          <article className="cap f3" data-cap="boss">
            <Count n="3">Development process</Count>
            <h2><span>A new boss</span></h2>
            <NeedTabs at="boss" />
            <ol className="stages">
              {['Lore', 'Concept', '2D art', '3D model', 'Animation', 'Voice'].map((s, i) => <li key={s}><a href={`#boss${i}`} data-go={`boss${i}`}><b>{i + 1}</b>{s}</a></li>)}
            </ol>
            <p className="line"><St s={STATUS.development} /><span id="stage-line" aria-live="polite">Why it lives in your world.</span></p>
          </article>
          <article className="cap f3" data-cap="sword">
            <Count n="3">Development process</Count>
            <h2><span>A new sword</span></h2>
            <NeedTabs at="sword" />
            <ul>
              <li data-at="204"><St s={STATUS.development} />Different wish, different modules: rarity, value, material.</li>
              <li data-at="208"><St s={STATUS.simulators} />Prices and power are tested in a simulator.</li>
            </ul>
          </article>
          <article className="cap f3" data-cap="quest">
            <Count n="3">Development process</Count>
            <h2><span>A new quest</span></h2>
            <NeedTabs at="quest" />
            <ul>
              <li data-at="214"><St s={STATUS.development} />Steps, people, rewards, and a page in the journal.</li>
            </ul>
          </article>
          <article className="cap f3" data-cap="choice">
            <Count n="3">Development process</Count>
            <h2><span>A hard choice</span></h2>
            <NeedTabs at="choice" />
            <ul>
              <li data-at="224"><St s={STATUS.development} />Branches, outcomes, skill checks, voices, camera.</li>
              <li data-at="228"><St s={STATUS.storyWalk} />Every branch is checked, so none leads to a dead end.</li>
            </ul>
          </article>
          <article className="cap f2 f4" data-cap="4">
            <Count n="4">Tests</Count>
            <h2><span>Find the bug</span> <span>first</span></h2>
            <ul>
              <li data-at="243"><St s={STATUS.simulators} />Stories, fights and economies run in simulators.</li>
              <li data-at="246"><St s={STATUS.simulatedPlayers} />Simulated players walk through the screens. The goal: a set of {NUM.goldenScenarios} scenarios.</li>
              <li data-at="249"><St s={STATUS.playthroughs} />Full playthroughs at scale, plus art and lore checks.</li>
            </ul>
          </article>
          <article className="cap f5" data-cap="web">
            <Count n="5">Shipping</Count>
            <h2><span>Play it</span> <span>in a tab</span></h2>
            <ul>
              <li data-at="284.5"><St s={STATUS.newGame} />Every starter game plays in a browser tab, with nothing for players to install.</li>
              <li data-at="286.5"><St s={STATUS.webEngine} />Too big for a tab? The agent helps you scale the design to fit.</li>
              <li data-at="288.5"><St s={STATUS.certification} />Checked on your machine, checked again by the marketplace, then approved by a person.</li>
            </ul>
            <p className="fine">A drawing, not a screenshot.</p>
          </article>
          <article className="cap f5 steam" data-cap="steam">
            <Count n="5">Shipping</Count>
            <h2><span>Or send it</span> <span>to Steam</span></h2>
            <ul>
              <li data-at="306"><St s={STATUS.steam} />Poof takes a game through the steps of a Steam release.</li>
              <li data-at="309"><St s={STATUS.steamTracking} />Poof already tracks the {NUM.steamMilestones} steps for one game. {NUM.steamNoneDone ? 'None is done yet.' : 'Some are done.'}</li>
              <li data-at="312"><St s={STATUS.shipKnowledge} />The know-how for shipping is already in the crate.</li>
            </ul>
          </article>
          <article className="cap f6" data-cap="6">
            <Count n="6">Pricing: free</Count>
            <h2><span>Your desk.</span> <span>Your tokens.</span></h2>
            <ul>
              <li data-at="336"><St s={STATUS.pricing} />Everything happens on your own device.</li>
              <li data-at="338"><St s={STATUS.pricing} />Private: your game stays with you.</li>
              <li data-at="340"><St s={STATUS.pricing} />Poof is free. It runs on your computer, using your own AI subscription or key.</li>
            </ul>
          </article>
          <section className="cap end" data-cap="end" aria-labelledby="h4x">
            <p className="count"><b>&rarr;</b> <span>Your turn</span></p>
            <h2 id="h4x"><span>Same crate.</span> <span>Your game.</span></h2>
            <div className="acts">
              <a className="btn big" href="#agent">Take Poof to your agent</a>
              <a className="btn plain" href="#top" data-top>Play it again</a>
            </div>
            <p className="fine">Your agent sets Poof up from its GitHub repository.</p>
            <p className="fine ways"><Link prefetch={false} href="/showcase/">See ten finished games</Link> <Link prefetch={false} href="/">Poof home</Link></p>
          </section>
          <AgentPlain />
        </main>

        <div className="say " data-pin="say0" data-in="12.8,20.4" aria-hidden="true"><span><i>You</i>Bring my game into Poof.</span></div>
        <div className="say " data-pin="say1" data-in="25,29.4" aria-hidden="true"><span><i>You</i>My jump feels floaty.<br />What do I fix?</span></div>
        <div className="say re" data-pin="ans1" data-in="25.9,29.4" aria-hidden="true"><span><i>Agent</i>Make the fall faster than the rise.</span></div>
        <div className="say " data-pin="say2" data-in="33.5,38" aria-hidden="true"><span><i>You</i>What is still undecided?</span></div>
        <div className="say re" data-pin="ans2" data-in="34.5,38" aria-hidden="true"><span><i>Agent</i>Two things: the ending and the music.</span></div>
        <div className="say " data-pin="say3" data-in="42,46.4" aria-hidden="true"><span><i>You</i>Show me the whole game.</span></div>
        <div className="say wish" data-pin="need" data-in="146.8,154.6" aria-hidden="true"><span>I want a new boss!</span></div>
        <div className="say wish" data-pin="need" data-in="204.2,213.8" aria-hidden="true"><span>I want a new sword!</span></div>
        <div className="say wish" data-pin="need" data-in="214.6,223.8" aria-hidden="true"><span>I want a new quest!</span></div>
        <div className="say wish" data-pin="need" data-in="224.6,233.2" aria-hidden="true"><span>I want a hard choice!</span></div>
        <div className="tag" data-pin="art0" data-in="98.2,108.8" aria-hidden="true"><b>Codex</b><St s={STATUS.codexImage} /></div>
        <div className="tag" data-pin="art1" data-in="98.6,108.8" aria-hidden="true"><b>Higgsfield</b><St s={STATUS.higgsfield} /></div>
        <div className="tag" data-pin="art2" data-in="99,108.8" aria-hidden="true"><b>Leonardo AI</b><St s={STATUS.leonardo} /></div>
        <div className="tag" data-pin="aud0" data-in="112.4,122.8" aria-hidden="true"><b>ElevenLabs</b><St s={STATUS.elevenLabs} /></div>
        <div className="tag" data-pin="aud1" data-in="113,122.8" aria-hidden="true"><b>Codex</b><St s={STATUS.codexAudio} /></div>
        <div className="roomtag" id="room-tag" aria-hidden="true" />

        <nav className="rail" aria-label="The six chapters">
          <a href="#c1" data-go="1" data-ch="0"><b>1</b><span>Start</span></a>
          <a href="#c2" data-go="2" data-ch="1"><b>2</b><span>Understand</span></a>
          <a href="#c3" data-go="3" data-ch="2"><b>3</b><span>Develop</span></a>
          <a href="#c4" data-go="4" data-ch="3"><b>4</b><span>Test</span></a>
          <a href="#c5" data-go="web" data-ch="4"><b>5</b><span>Ship</span></a>
          <a href="#c6" data-go="6" data-ch="5"><b>6</b><span>Pricing</span></a>
          <a href="#end" data-go="end" data-ch="6" className="last" aria-label="Your turn"><b aria-hidden="true">&rarr;</b></a>
        </nav>
      </div>

      {/* the length of the story */}
      <div id="track" />

      <noscript><style dangerouslySetInnerHTML={{ __html: NOSCRIPT_CSS }} /></noscript>
    </>
  );
}

/* Without script the six chapters stand as a column of panels. The prototype put a still print behind each one;
   the prints are not ported (Ink to Life is the fallback), so each panel stands on its chapter's ground colour. */
const NOSCRIPT_CSS = [
  ':where(.crate) #veil,:where(.crate) #motion,:where(.crate) [data-pin],:where(.crate) .rail,:where(.crate) .pick,:where(.crate) #listen,:where(.crate) #loading,:where(.crate) .crate-host{display:none!important}',
  'body{background:var(--ink)}',
  ':where(.crate) #ui{position:static!important;overflow:visible!important;height:auto!important;visibility:visible!important}',
  ':where(.crate) .cap{position:relative!important;inset:auto!important;width:auto!important;max-width:none!important;margin:0 0 6px!important;padding:120px 5vw 5vw!important;box-sizing:border-box;display:flex!important;flex-direction:column;justify-content:flex-end;align-items:flex-start;background:var(--ink);opacity:1!important;visibility:visible!important;transform:none!important}',
  ':where(.crate) .cap.f3,:where(.crate) .cap.f5{background:var(--paper)}:where(.crate) .cap.end{background:var(--yellow)}',
  ':where(.crate) .cap li,:where(.crate) .cap h2 span,:where(.crate) .cap .fine{opacity:1!important;transform:none!important}',
  ':where(.crate) .cap:before,:where(.crate) .cap:after{display:none!important}',
  ':where(.crate) .cap dl,:where(.crate) .cap dl *{opacity:1!important;transform:none!important}',
  'html,body{overflow-x:hidden}',
  ':where(.crate) #track{height:0!important;min-height:0!important}',
  '@media(max-width:700px){:where(.crate) .cap{padding:60px 16px 24px!important}}',
].join('');
