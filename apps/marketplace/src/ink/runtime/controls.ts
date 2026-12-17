// The page's own controls, as in the prototype: blueprint stages with their notes, the choices that recast the
// drawing (guardian, treasure, shield, alarm, dodge, setup), "Run the fight" and "Trace the paths".
import { SCENE } from '../scenes';
import { mixLabels, NODES } from './copy';
import type { Sound } from './sound';
import type { StageState } from './stage';

export interface ControlsContext {
  page: HTMLElement;
  root: HTMLElement;
  art: Record<string, HTMLElement>;
  on: (target: EventTarget, type: string, fn: (e: Event) => void) => void;
  later: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  sound: Sound;
  st: StageState;
  /** The runtime's ambient clock (impact and dodge timings are measured on it). */
  now: () => number;
  reduced: () => boolean;
  /** The drawing must redraw its slow-changing parts. */
  invalidate: () => void;
  wake: () => void;
}

const MODES = ['craft', 'hub', 'full'];
const MODE_ART: Record<string, string> = { craft: 'book', hub: 'hub', full: 'studio' };

/** Closes a blueprint's open stage note (and returns focus to its stage). */
export function closeNode(scene: HTMLElement, focus = false): void {
  const active = scene.querySelector<HTMLElement>('[aria-pressed=true]');
  active?.setAttribute('aria-pressed', 'false');
  scene.querySelector<HTMLElement>('.callout')!.hidden = true;
  if (focus) active?.focus({ preventScroll: true });
}

export function wireControls(c: ControlsContext): void {
  const { page, root, art, on, sound, st, reduced } = c;
  const one = (sel: string) => page.querySelector<HTMLElement>(sel)!;
  const all = (sel: string) => Array.from(page.querySelectorAll<HTMLElement>(sel));

  // Blueprints: a stage opens its note in a callout.
  all('.blueprint').forEach((scene, i) => {
    const info = scene.querySelector<HTMLElement>('.callout')!;
    on(scene.querySelector('.close-tip')!, 'click', () => closeNode(scene, true));
    scene.querySelectorAll<HTMLElement>('.module').forEach((btn, j) => {
      btn.style.setProperty('--n', String(j));
      on(btn, 'click', () => {
        const pressed = btn.getAttribute('aria-pressed') === 'true';
        closeNode(scene);
        if (pressed) return;
        btn.setAttribute('aria-pressed', 'true');
        info.querySelector('h3')!.textContent = btn.querySelector('b')!.textContent;
        info.querySelector('p')!.textContent = (NODES[i]?.[j] ?? '').replaceAll('RELIC', root.dataset.relic ?? '').replaceAll('BEAST', root.dataset.beast ?? '');
        info.querySelector('.detail-art')!.replaceChildren(btn.querySelector('.sketch')!.cloneNode(true));
        info.dataset.stage = String(j);
        info.hidden = false;
        if (!reduced()) {
          const dx = j === 0 || j === 5 ? -39 : j === 1 || j === 4 ? 0 : 39;
          info.animate([{ transform: 'translate(' + dx + '%,' + (j < 3 ? -74 : 74) + '%) scale(.36)', opacity: 0.15 }, { transform: 'none', opacity: 1 }], { duration: 280, easing: 'cubic-bezier(.14,.83,.3,1)' });
        }
        sound.chime(j);
        c.wake();
      });
    });
  });

  // Choices recast the drawing and the words that name the choice.
  function updateMix() {
    const [image, audio] = mixLabels(root.dataset.tool ?? 'bolt', root.dataset.audio ?? 'bells');
    one('.mix-image').textContent = image;
    one('.mix-sound').textContent = audio;
  }
  function highlightMode() {
    all('.beat1 li').forEach((item, i) => item.toggleAttribute('data-active', MODES[i] === root.dataset.mode));
  }
  highlightMode();
  for (const key of ['beast', 'relic', 'tool', 'audio', 'move', 'mode'] as const) {
    const buttons = all('button[data-' + key + ']');
    for (const btn of buttons) {
      on(btn, 'click', () => {
        root.dataset[key] = btn.dataset[key];
        buttons.forEach((b) => b.setAttribute('aria-pressed', String(btn === b)));
        all('[data-' + key + '-name]').forEach((span) => (span.textContent = root.dataset[key] ?? ''));
        if (key === 'mode') highlightMode();
        if (key === 'audio' || key === 'tool') updateMix();
        if (key === 'move') st.dodgeStart = c.now();
        if (key === 'audio') void sound.preview(btn);
        else sound.chime(buttons.indexOf(btn) + 1);
        const layer = ({ beast: art.guardian, relic: art.treasure, mode: art[MODE_ART[root.dataset.mode ?? 'full'] ?? 'studio'], audio: art.phones } as Record<string, HTMLElement | undefined>)[key];
        if (layer && !reduced()) {
          for (const target of layer.querySelectorAll('picture')) {
            target.animate([{ scale: 1.2, rotate: '-5deg' }, { scale: 1, rotate: '0deg' }], { duration: 380, easing: 'cubic-bezier(.15,.83,.3,1)' });
          }
        }
        c.invalidate();
        c.wake();
      });
    }
  }

  on(one('#simulate'), 'click', () => {
    st.impactStart = c.now();
    const badge = one('.result b');
    badge.textContent = 'Testing…';
    sound.chime(0);
    c.later(() => {
      badge.textContent = 'Fire blocked';
      if (st.frame === SCENE.combat) sound.chime(4);
    }, reduced() ? 200 : 850);
    c.wake();
  });
  const traceLabel = one('#trace span');
  let traceTimer: ReturnType<typeof setTimeout> | undefined;
  on(one('#trace'), 'click', () => {
    one('.tree')
      .getAnimations({ subtree: true })
      .forEach((a) => {
        a.currentTime = 0;
        a.play();
      });
    traceLabel.textContent = 'Dead end found';
    clearTimeout(traceTimer);
    traceTimer = c.later(() => (traceLabel.textContent = 'Trace the paths'), 2050);
    sound.chime(1);
  });
}
