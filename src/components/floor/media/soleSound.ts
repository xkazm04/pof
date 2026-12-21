/**
 * One sound at a time on the Floor Plan: a player claims the sound when it starts and whoever held it is paused. Every
 * audible element goes through here (muted clips do not claim).
 */
let holder: HTMLMediaElement | null = null;

export function claimSound(el: HTMLMediaElement): void {
  if (holder && holder !== el && !holder.paused) holder.pause();
  holder = el;
}

export function releaseSound(el: HTMLMediaElement | null): void {
  if (el && holder === el) holder = null;
}
