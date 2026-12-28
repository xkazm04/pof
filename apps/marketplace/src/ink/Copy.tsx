// The words of Ink to Life: sixteen scenes in the Crate's six chapters, served as HTML (a reader without
// script gets all of them as a reading edition). Copy is the prototype's, verbatim, except where the Crate's
// facts and status marks rule (see PROVENANCE.md) and the two added chapter-3 scenes (quest, story decision).
import Link from 'next/link';
import type { ReactNode } from 'react';
import { FACTS, type Status } from '@m/content/facts';
import { AUDIO, IMAGE } from '@m/content/words';
import { Art, type InkArt } from './Art';
import { BeastName, Li, RelicName, Stamp, StatusMark, Underline } from './marks';
import { CHAPTERS, TAB_GROUPS } from './scenes';

const ext = (
  <svg aria-hidden="true">
    <use href="#external" />
  </svg>
);
const arrow = (
  <svg aria-hidden="true">
    <use href="#arrow" />
  </svg>
);

const knowHow = FACTS.modes.find((m) => m.id === 'know-how')!;

interface BeatProps {
  n: number;
  chapter: number;
  status: Status;
  title: readonly [string, string];
  /** The noscript print: the drawing that stands for the scene, and the line that replaces its interaction. */
  print: InkArt;
  summary?: string;
  brief?: string;
  children: ReactNode;
  /** Shown after the bullets, before the tabs (asks, actions, the mix line). */
  extra?: ReactNode;
}

function Beat({ n, chapter, status, title, print, summary, brief, children, extra }: BeatProps) {
  const ch = CHAPTERS[chapter]!;
  const tabs = TAB_GROUPS.find((g) => g.chapter === chapter);
  return (
    <article className={`beat${n}`} data-chapter={chapter} hidden={n !== 0}>
      <div className="meta">
        <span className="index" aria-label={`Chapter ${chapter + 1} of 6`}>
          0{chapter + 1}
          <i>/</i>
          <span>06</span>
        </span>
        <i className="rule"></i>
        <span className="chapter">{ch.name}</span>
        <StatusMark status={status} />
      </div>
      <h2>
        <span>{title[0]}</span>{' '}
        <em>
          {title[1]}
          <Underline />
        </em>
      </h2>
      {brief ? <p className="brief">{brief}</p> : null}
      <ul>{children}</ul>
      {extra}
      {tabs ? (
        <div className="tabs" role="group" aria-label={ch.name}>
          {tabs.items.map((t) => (
            <button key={t.goto} data-goto={t.goto} aria-current={t.goto === n ? 'step' : undefined}>
              {t.label}
            </button>
          ))}
        </div>
      ) : null}
      <noscript>
        <Art name={print} className="print-art" alt="Stylized illustration" />
      </noscript>
      {summary ? (
        <noscript>
          <p className="summary">{summary}</p>
        </noscript>
      ) : null}
    </article>
  );
}

const chain = (stages: readonly string[]) => stages.join(' → ');

export const QUEST_STAGES = ['Brief', 'Objectives', 'Characters', 'Reward', 'Journal', 'Test gate'] as const;
export const CHOICE_STAGES = ['Brief', 'Branches', 'Conditions', 'Skill check', 'Voice lines', 'Camera'] as const;

export function Copy() {
  const T = FACTS.tests;
  return (
    <div className="copy" aria-live="polite" aria-atomic="true">
      <Beat
        n={0}
        chapter={0}
        status={FACTS.onboarding.newGame.status}
        title={['Bring your', 'AI agent.']}
        print="cat"
        extra={
          <>
            <p className="ask">
              Ask your agent <span>· One sentence to paste</span>
            </p>
            <a className="call agent-link" href="#agent">
              <span>Start your own game</span>
              {ext}
            </a>
          </>
        }
      >
        <Li>Poof is a game studio on your machine.</Li>
        <Li>You direct. Your AI coding agent (such as Claude Code or OpenAI Codex) builds the game.</Li>
        <Li>Start from one of {FACTS.onboarding.newGame.starters} small games.</Li>
      </Beat>

      <Beat n={1} chapter={0} status={FACTS.chapters.start} title={['Unpack', 'Poof.']} print="studio">
        <li>
          <div>
            <b>Know-how</b>
            {knowHow.status !== FACTS.chapters.start ? (
              <>
                <Stamp status={knowHow.status} />{' '}
              </>
            ) : null}
            <i>For you if</i> you build in your own engine. <i>You get</i> game craft tips. <i>You need</i> your agent.
          </div>
        </li>
        <li>
          <div>
            <b>Project hub</b><i>For you if</i> you would rather chat. <i>You get</i> an agent that remembers your project. <i>You need</i> a small helper too.
          </div>
        </li>
        <li>
          <div>
            <b>Full studio</b><i>For you if</i> you want to see it. <i>You get</i> screens for the plan and every drawing. <i>You need</i> Poof open.
          </div>
        </li>
      </Beat>

      <Beat n={2} chapter={1} status={FACTS.chapters.understanding} title={['Map your', 'game.']} print="castle" summary="What lies in the vault? A crown or a key.">
        <Li>The full studio maps story, cast, art, sound and systems on the Floor Plan, a drawn map of your whole project.</Li>
        <Li>Your agent cites lore from your game files and flags conflicts.</Li>
      </Beat>

      <Beat n={3} chapter={1} status={FACTS.chapters.understanding} title={['Cast a', 'guardian.']} print="dragon" summary="Who guards the castle? A dragon or a phoenix.">
        <Li>Give each character a role in the world.</Li>
        <Li>
          The castle hides the last <RelicName />.
        </Li>
        <Li>
          The <BeastName /> at the gate is your final boss.
        </Li>
      </Beat>

      <Beat
        n={4}
        chapter={1}
        status={FACTS.generatorComparison}
        title={['Find the', 'look.']}
        print="bolt"
        summary={`Image tools today include ${IMAGE.today}.${IMAGE.planned}`}
      >
        <Li>Compare art styles for a fireproof shield.</Li>
        <Li>Carry its design into the boss fight.</Li>
      </Beat>

      <Beat
        n={5}
        chapter={1}
        status={FACTS.generatorComparison}
        title={['Score the', 'battle.']}
        print="phones"
        summary={`${AUDIO.today} audio works today.${AUDIO.planned}`}
        extra={
          <div className="mix-print">
            <span className="mix-image">Codex</span>
            <i>+</i>
            <span className="mix-sound">ElevenLabs</span>
          </div>
        }
      >
        <Li>Mix image and sound tools for the same game.</Li>
        <Li>Compose the theme. Cue the alarm when the gate opens.</Li>
      </Beat>

      <Beat n={6} chapter={1} status={FACTS.chapters.understanding} title={['Make it', 'move.']} print="knight" summary="The knight can dash or double-jump in this example.">
        <Li>Design movement and combat together.</Li>
        <Li>Give the knight a way past the flames.</Li>
        <Li stamp="today">Poof connects to Godot and Unreal Engine 5.</Li>
      </Beat>

      <Beat
        n={7}
        chapter={2}
        status={FACTS.chapters.development}
        title={['Build a', 'boss.']}
        print="dragon"
        brief="I want to design a new boss."
        summary="Lore and role → Art concept → 2D art → 3D and rigging → Animation → Voice acting"
      >
        <Li>
          The blueprint links six modules for your <BeastName />.
        </Li>
        <Li>Each stage ends with a check.</Li>
      </Beat>

      <Beat
        n={8}
        chapter={2}
        status={FACTS.chapters.development}
        title={['Forge a', 'shield.']}
        print="bolt"
        brief="I need a shield that blocks fire."
        summary="Concept brief → Type and rarity → Affixes → Material → Icon art → Test gate"
      >
        <Li>Turn the shield concept into equipment.</Li>
        <Li>
          Test its effect against the <BeastName /> before it goes into the engine.
        </Li>
      </Beat>

      <Beat
        n={9}
        chapter={2}
        status={FACTS.chapters.development}
        title={['Plan a', 'quest.']}
        print="scroll"
        brief="I need a quest that ends at the vault."
        summary={chain(QUEST_STAGES)}
      >
        <Li>Steps, people and a reward: the last <RelicName />.</Li>
        <Li>A page in the journal tells the player why.</Li>
      </Beat>

      <Beat
        n={10}
        chapter={2}
        status={FACTS.chapters.development}
        title={['Split the', 'story.']}
        print="signpost"
        brief="I want a hard choice at the gate."
        summary={chain(CHOICE_STAGES)}
      >
        <Li>
          Fight the <BeastName />, or talk your way past.
        </Li>
        <Li stamp="today">Every branch is checked, so none leads to a dead end.</Li>
      </Beat>

      <Beat
        n={11}
        chapter={3}
        status="today"
        title={['Test the', 'fight.']}
        print="knight"
        summary="The shield blocks the guardian’s fire."
        extra={
          <button id="simulate" className="action take">
            <span>Run the fight</span>
            {arrow}
          </button>
        }
      >
        <Li>Poof shows your agent how to simulate fights and encounters.</Li>
        <Li>Try the shield against a burst of fire.</Li>
        <Li>Check the game’s economy, too.</Li>
      </Beat>

      <Beat
        n={12}
        chapter={3}
        status="today"
        title={['Trace the', 'story.']}
        print="book"
        summary="Fighting opens the vault. Negotiating leads to a dead end."
        extra={
          <button id="trace" className="action take">
            <span>Trace the paths</span>
            {arrow}
          </button>
        }
      >
        <Li>Find dead ends and unreachable scenes in the story tree.</Li>
        <Li stamp={T.building.length ? 'building' : 'today'}>Simulated players test key routes through your screens.</Li>
        <Li stamp={T.planned.length ? 'planned' : 'today'}>Full playthroughs at scale, plus art and lore checks.</Li>
      </Beat>

      <Beat n={13} chapter={4} status={FACTS.shipping.steam} title={['Head for', 'Steam.']} print="dragon">
        <Li stamp={FACTS.shipping.shipKnowledge}>Your agent can use Poof’s release guides.</Li>
        <Li>Plan the store page, prepare the build and take the game to Steam.</Li>
      </Beat>

      <Beat n={14} chapter={4} status={FACTS.shipping.webEngine} title={['Play in', 'a tab.']} print="laptop">
        <Li>Adapt the controls and pace for the web.</Li>
        <Li stamp={FACTS.onboarding.newGame.status}>Every starter game plays in a browser, with nothing to install.</Li>
        <Li>Before listing, Poof checks the game locally, the marketplace retests it and a person reviews it.</Li>
      </Beat>

      <Beat
        n={15}
        chapter={5}
        status={FACTS.pricing.status}
        title={['Poof is', 'free.']}
        print="player"
        extra={
          <>
            <a className="action take agent-link" href="#agent">
              <span>Take Poof to your agent</span>
              {ext}
            </a>
            <a className="desk-link" href="/what-poof-does/?stay=1">
              Desktop version
            </a>
            <Link prefetch={false} className="more-link" href="/showcase/">
              See ten finished games
            </Link>
          </>
        }
      >
        <Li>Build privately on your own device.</Li>
        <Li>Poof is free. It runs on your computer, using your own AI subscription or key.</Li>
        <Li stamp="planned">Open-source release.</Li>
      </Beat>
    </div>
  );
}
