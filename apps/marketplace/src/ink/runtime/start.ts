// Ink to Life's behaviour, the prototype's ink.js as one start function with a full teardown (React may mount it
// twice in development). Native document scrolling drives a fixed stage; one animation loop interpolates the
// layers; the picture settles at the nearest pose after a pause without moving the document.
//
// Port changes (PROVENANCE.md): the loop sleeps when the picture is at rest and nobody has touched the page for
// IDLE_MS (it wakes on scroll, wheel, touch, pointer, keys, resize, visibility, dialog close and any control),
// and ambient motion runs on its own clock so nothing jumps when it wakes; the prototype's onboarding dialog is
// the shelf's (openAgent); 16 scenes (see ../scenes.ts).
import { ANCHORS, CHAPTERS, LAST_SCENE, SCENE } from '../scenes';
import { closeNode, wireControls } from './controls';
import { detailRows, SUMMARIES } from './copy';
import { createDetails } from './details';
import { clamp, mix, smooth } from './math';
import { clearProcedural, drawProcedural } from './procedural';
import { Sound } from './sound';
import { createStage } from './stage';

export interface InkOptions {
  /** Framework names for the close reading ("Decision story and Web action"). */
  frameworks: readonly string[];
  /** Opens the shared onboarding dialog. */
  openAgent: () => void;
}

/** After this long without input, with the picture at rest, the loop stops (acceptance: none after 2 s). */
export const IDLE_MS = 1400;

export function startInk(page: HTMLElement, opts: InkOptions): () => void {
  const ac = new AbortController();
  const { signal } = ac;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const later = (fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
    return id;
  };
  const one = <T extends Element = HTMLElement>(sel: string) => page.querySelector<T>(sel)!;
  const all = <T extends Element = HTMLElement>(sel: string) => Array.from(page.querySelectorAll<T>(sel));
  const byId = (id: string) => page.querySelector<HTMLElement>('#' + id)!;
  const on = (target: EventTarget, type: string, fn: (e: Event) => void, extra?: AddEventListenerOptions) =>
    target.addEventListener(type, fn, { ...extra, signal });

  const root = one('.viewport');
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  const portrait = matchMedia('(max-aspect-ratio: 1/1)');
  const reduced = () => media.matches;
  const mob = () => portrait.matches;

  const parts = { streaks: byId('streaks'), shine: byId('shine'), draft: byId('draft'), drops: byId('drops'), glints: byId('glints') };
  drawProcedural(parts);

  const art: Record<string, HTMLElement> = {};
  for (const item of all('.cut')) art[item.id] = item;
  const articles = all('.copy article');
  const thumbs = all('.thumb');
  const overlays = all('.scene');
  const guide = byId('guide');
  const next = byId('next');
  const prev = byId('prev') as HTMLButtonElement;
  const inspect = byId('inspect');
  const starts = CHAPTERS.map((c) => c.start as number);
  const sound = new Sound();

  const st = { frame: -1, mouseX: 0, mouseY: 0, impactStart: -5000, dodgeStart: -5000, blinking: false };
  let aimX = 0;
  let aimY = 0;
  let jump: { from: number; to: number; start: number; duration: number } | null = null;
  let shown = 0;
  let scroll = 0;
  let distance = 1;
  let raf = 0;
  let was = 0;
  let restTimer: ReturnType<typeof setTimeout> | undefined;
  let settled = false;
  // Ambient time: advances only while the loop runs, so a sleeping picture resumes where it stopped.
  let clock = 0;
  let lastInput = performance.now();
  let atRest = false;
  let sleeping = false;

  const reading = () => !!document.querySelector('dialog[open]');

  // The chapter strip's hover label.
  const peek = document.createElement('div');
  peek.className = 'peek';
  peek.hidden = true;
  peek.setAttribute('aria-hidden', 'true');
  one('.desk').append(peek);
  let hoverTimer: ReturnType<typeof setTimeout> | undefined;
  function hidePeek() {
    clearTimeout(hoverTimer);
    peek.hidden = true;
  }
  thumbs.forEach((button, i) => {
    const label = button.dataset.label ?? '';
    function previewChapter() {
      hidePeek();
      if (Number(articles[st.frame]?.dataset.chapter) === i) return;
      hoverTimer = later(() => {
        const num = document.createElement('i');
        num.textContent = '0' + (i + 1);
        peek.replaceChildren(num, label);
        peek.hidden = false;
      }, 175);
    }
    on(button, 'pointerenter', (e) => {
      if ((e as PointerEvent).pointerType === 'mouse') previewChapter();
    });
    on(button, 'pointerleave', hidePeek);
    on(button, 'focus', () => {
      if (button.matches(':focus-visible')) previewChapter();
    });
    on(button, 'blur', hidePeek);
  });

  function refreshGuide() {
    const end = st.frame === LAST_SCENE;
    const label = st.frame === 0 ? 'unpack' : st.frame === 1 && innerWidth > 500 ? 'map your game' : 'explore';
    one('#guide span').textContent = end ? 'Back to start' : (mob() ? 'Swipe up to ' : 'Scroll to ') + label;
    guide.classList.toggle('finished', end);
  }

  /**
   * A scene that leaves may hold the keyboard's focus, and a hidden control cannot. The focus goes to the same tab of
   * the new scene, or to its title; Previous, switched off on the first scene, passes it to Next.
   */
  function handFocus(held: Element | null, current: number) {
    if (!held || held === document.body) return;
    if (held === prev && prev.disabled) {
      next.focus({ preventScroll: true });
      return;
    }
    const scene = held.closest('.copy article, .desk .scene');
    if (!(scene instanceof HTMLElement) || !page.contains(scene) || !scene.hidden) return;
    const article = articles[current]!;
    const tab = held.closest('.tabs') ? article.querySelector<HTMLElement>('.tabs [aria-current]') : null;
    const title = article.querySelector<HTMLElement>('h2')!;
    title.tabIndex = -1;
    (tab ?? title).focus({ preventScroll: true });
  }

  function turn(current: number) {
    const held = document.activeElement;
    hidePeek();
    root.style.setProperty('--dir', String(current > st.frame ? 1 : -1));
    root.dataset.frame = String(current);
    const ch = Number(articles[current]!.dataset.chapter);
    one('.artwork').setAttribute('aria-label', 'Stylised art. ' + SUMMARIES[current]);
    articles.forEach((article, i) => {
      article.hidden = i !== current;
      article.classList.toggle('arrive', i === current && st.frame >= 0);
    });
    overlays.forEach((scene) => {
      const active = Number(scene.dataset.at) === current;
      scene.hidden = !active;
      scene.classList.toggle('in', active);
      if (!active && scene.classList.contains('blueprint')) closeNode(scene);
    });
    thumbs.forEach((button, i) => {
      if (i === ch) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    });
    prev.disabled = current === 0;
    next.setAttribute('aria-label', current === LAST_SCENE ? 'Replay from the start' : 'Next scene');
    next.querySelector('use')!.setAttribute('href', current === LAST_SCENE ? '#redo' : '#arrow');
    if (current === SCENE.combat) st.impactStart = clock;
    if (st.frame >= 0 && !reading()) sound.chime(ch);
    if (st.frame === SCENE.sound) sound.stopSample();
    st.frame = current;
    refreshGuide();
    handFocus(held, current);
  }

  const stage = createStage(
    {
      root,
      art,
      byId,
      silk: byId('silk') as unknown as HTMLCanvasElement,
      bot: one<HTMLImageElement>('#artist img'),
      orbit: byId('orbit') as unknown as SVGPathElement,
      run: one('#track div'),
      articles,
      starts,
      caseEl: one('.case'),
      machine: one('.machine'),
    },
    st,
    { reduced, phone: mob, turn },
  );

  // Scroll remains native. A short hold on either side of each stop makes the poses easy to land on, even with
  // a trackpad. At rest settle the art only, without changing the document position under the reader's finger.
  const scrollStep = () => LAST_SCENE * clamp(window.scrollY / (distance * LAST_SCENE));
  function measure() {
    distance = (document.documentElement.scrollHeight - innerHeight) / LAST_SCENE || 1;
    scroll = shown = scrollStep();
    jump = null;
    stage.invalidate();
    settled = true;
    refreshGuide();
    wake();
  }
  function request() {
    if (!raf) raf = requestAnimationFrame(tick);
  }
  /** Something happened: note it and make sure the loop runs. */
  function wake() {
    lastInput = performance.now();
    if (sleeping) {
      sleeping = false;
      root.classList.remove('idle');
      was = lastInput - 16;
    }
    request();
  }
  function sleep() {
    sleeping = true;
    root.classList.add('idle');
  }
  /** Schedules the next frame unless the picture is at rest, untouched and nothing timed is playing. */
  function keepAlive(t: number) {
    const busy = jump || !atRest || t - lastInput < IDLE_MS || st.blinking || clock - st.impactStart < 1500 || clock - st.dodgeStart < 800;
    if (busy) request();
    else sleep();
  }
  function tick(t: number) {
    raf = 0;
    if (reading() || document.hidden) return;
    const dt = Math.min(80, Math.max(1, t - was));
    if (!jump && Math.abs(scroll - shown) < 0.0002 && !reduced() && dt < 24) {
      keepAlive(t);
      return;
    }
    was = t;
    clock += dt;
    const previous = shown;
    if (jump) {
      const ratio = clamp((t - jump.start) / jump.duration);
      const progress = smooth(0, 1, ratio);
      shown = scroll = mix(jump.from, jump.to, progress);
      window.scrollTo(0, shown * distance);
      if (ratio === 1) jump = null;
      atRest = false;
    } else {
      const k = Math.floor(scroll);
      const aim = settled || reduced() ? Math.round(scroll) : k + smooth(0.07, 0.93, scroll - k);
      shown = reduced() ? aim : mix(shown, aim, 1 - Math.exp(-dt / 67));
      if (Math.abs(aim - shown) < 0.0003) shown = aim;
      atRest = settled && shown === aim;
    }
    st.mouseX = mix(st.mouseX, aimX, 1 - Math.exp(-dt / 132));
    st.mouseY = mix(st.mouseY, aimY, 1 - Math.exp(-dt / 132));
    stage.draw(shown, reduced() ? 0 : clock, Math.max(-1, Math.min(1, (shown - previous) * 15)));
    if (!reduced()) keepAlive(t);
  }
  function cancel() {
    hidePeek();
    root.classList.remove('landing');
    jump = null;
  }
  function go(to: number) {
    cancel();
    lastInput = performance.now();
    const dest = Math.max(0, Math.min(LAST_SCENE, to));
    const hops = Math.abs(dest - shown);
    if (reduced() || hops > 1.45 || hops < 0.015) {
      if (!reduced() && hops > 1.45) {
        one('.plate').animate([{ scale: 0.89, rotate: '-3deg', opacity: 0.36 }, { scale: 1, rotate: '0deg', opacity: 1 }], { duration: 395, easing: 'cubic-bezier(.15,.84,.27,1)' });
      }
      scroll = shown = dest;
      window.scrollTo(0, dest * distance);
      stage.draw(dest, reduced() ? 0 : clock, 0);
      wake();
    } else {
      jump = { from: shown, to: dest, start: performance.now(), duration: 330 + hops * 510 };
      wake();
    }
  }
  function advance() {
    const at = jump ? jump.to : st.frame;
    go(at === LAST_SCENE ? 0 : at + 1);
  }
  let wide = innerWidth, tall = document.documentElement.scrollHeight;
  function resize() {
    const anchor = scroll;
    // A phone's browser bar slid: the page is as wide and as long as before and only the window grew or shrank.
    // Scrolling the document back here would pull it from under the finger, so the picture eases to where it is.
    const bar = innerWidth === wide && document.documentElement.scrollHeight === tall;
    wide = innerWidth;
    tall = document.documentElement.scrollHeight;
    if (bar && !jump) {
      distance = (tall - innerHeight) / LAST_SCENE || 1;
      scroll = scrollStep();
      stage.invalidate();
      wake();
      return;
    }
    measure();
    if (Math.abs(scroll - anchor) > 0.002 && !reading()) {
      window.scrollTo(0, anchor * distance);
      shown = scroll = anchor;
    }
  }

  on(document, 'scroll', () => {
    if (!jump && !reading()) {
      hidePeek();
      scroll = scrollStep();
      settled = false;
      clearTimeout(restTimer);
      restTimer = later(() => {
        settled = true;
        wake();
      }, 260);
    }
    wake();
  }, { passive: true });
  on(window, 'resize', resize);
  on(document, 'visibilitychange', () => {
    if (!document.hidden) wake();
  });
  on(window, 'pageshow', measure);
  on(media, 'change', measure);
  on(portrait, 'change', resize);
  on(document, 'wheel', () => {
    cancel();
    wake();
  }, { passive: true });
  on(document, 'touchstart', () => {
    cancel();
    wake();
  }, { passive: true });
  on(document, 'touchmove', wake, { passive: true });
  on(document, 'pointermove', (ev) => {
    const e = ev as PointerEvent;
    if (e.pointerType !== 'mouse' || reading() || reduced()) return;
    aimX = (e.clientX / innerWidth) * 2 - 1;
    aimY = (e.clientY / innerHeight) * 2 - 1;
    wake();
  });
  on(document.documentElement, 'pointerleave', () => {
    aimX = aimY = 0;
    wake();
  });
  // Any dialog closing (the close reading, or the shelf's onboarding dialog) hands the page back to the loop.
  on(document, 'close', wake, { capture: true });
  on(document, 'keydown', (ev) => {
    const e = ev as KeyboardEvent;
    if (e.altKey || e.ctrlKey || e.metaKey || reading()) return;
    wake();
    if (e.key === 'Escape') {
      const active = page.querySelector<HTMLElement>('.blueprint:not([hidden])');
      if (active) closeNode(active, true);
      return;
    }
    let target = jump ? jump.to : st.frame;
    switch (e.key) {
      case 'Home':
        target = 0;
        break;
      case 'End':
        target = LAST_SCENE;
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
      case 'PageUp':
        target--;
        break;
      case 'ArrowRight':
      case 'ArrowDown':
      case 'PageDown':
        target++;
        break;
      case ' ':
        if ((e.target as Element | null)?.closest('button,a')) return;
        target += e.shiftKey ? -1 : 1;
        break;
      default:
        return;
    }
    e.preventDefault();
    if (!e.repeat) go(target);
  });
  for (const btn of all('[data-goto]')) on(btn, 'click', () => go(Number(btn.dataset.goto)));
  on(prev, 'click', () => go((jump ? jump.to : st.frame) - 1));
  on(next, 'click', advance);
  on(guide, 'click', advance);
  on(one('.home'), 'click', () => go(0));

  wireControls({ page, root, art, on, later, sound, st, now: () => clock, reduced, invalidate: () => stage.invalidate(), wake });

  // The close reading of the current scene.
  const details = createDetails(
    {
      dialog: byId('details') as HTMLDialogElement,
      big: byId('enlargement'),
      title: byId('detail-title'),
      meta: byId('detail-meta'),
      data: byId('detail-data'),
      zoomOut: all<HTMLButtonElement>('.magnification button')[0]!,
      zoomIn: all<HTMLButtonElement>('.magnification button')[1]!,
      back: one('#details .back'),
      close: one('#details .x'),
    },
    signal,
  );
  function openDetails() {
    cancel();
    sound.stopSample();
    const c = { beast: root.dataset.beast ?? 'dragon', relic: root.dataset.relic ?? 'crown', tool: root.dataset.tool ?? 'bolt', mode: root.dataset.mode ?? 'full' };
    const [title, image, entries] = detailRows(st.frame, c, opts.frameworks);
    const picture = page.querySelector(`.artwork [data-art="${image}"], .desk [data-art="${image}"]`);
    details.open(title, articles[st.frame]!.querySelector('.meta'), entries, picture);
  }
  on(byId('look'), 'click', openDetails);
  on(inspect, 'click', openDetails);

  // "Ask your agent" and "Take Poof to your agent": the shelf's onboarding dialog.
  function agent() {
    cancel();
    sound.stopSample();
    opts.openAgent();
  }
  for (const link of all('.agent-link')) {
    on(link, 'click', (e) => {
      e.preventDefault();
      agent();
    });
  }

  const soundButton = byId('sound');
  on(soundButton, 'click', () => {
    void sound.toggle().then((enabled) => {
      if (enabled === null) {
        soundButton.hidden = true;
        return;
      }
      soundButton.setAttribute('aria-pressed', String(enabled));
      soundButton.title = enabled ? 'Turn sound off' : 'Turn sound on';
      byId('sound-text').textContent = enabled ? 'Sound on' : 'Sound off';
      if (enabled) sound.chime(st.frame);
    });
  });

  measure();
  // A link that names a part of the story (the Crate's anchors survive its phone redirect) starts there.
  const anchor = location.hash.slice(1);
  if (anchor === 'agent') later(agent, 0);
  else if (anchor in ANCHORS) {
    const at = ANCHORS[anchor]!;
    scroll = shown = at;
    window.scrollTo(0, at * distance);
  }
  if (shown === 0 && !reduced()) {
    root.classList.add('landing');
    later(() => root.classList.remove('landing'), 900);
  }
  stage.draw(reduced() ? Math.round(shown) : shown, reduced() ? 0 : clock, 0);

  return () => {
    ac.abort();
    for (const id of timers) clearTimeout(id);
    timers.clear();
    clearTimeout(restTimer);
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    sound.dispose();
    stage.dispose();
    peek.remove();
    clearProcedural(parts);
    root.classList.remove('idle', 'landing');
  };
}
