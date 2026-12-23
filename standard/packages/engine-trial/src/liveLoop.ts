/** The live page's frame loop, and the line in which the page says why there is no moving picture. */

export const reasonOf = (error: unknown): string => error instanceof Error ? error.message : String(error);

/** What the 3D inspection page says when its view could not start, or stopped after it had been `shown`. */
export const viewProblem = (error: unknown, shown: boolean): string => shown
  ? 'The live view stopped: '+reasonOf(error)+'. Reload the page, or use Compare films.'
  : 'The live view could not start: '+reasonOf(error)+'. Use Compare films to see the captured views.';

/** Runs `step` once a frame while it answers true. A step that throws ends the loop, and `stopped` gets the reason. */
export function runFrames(
  step: (now: number) => boolean, stopped: (why: string) => void,
  next: (frame: (now: number) => void) => void = frame => { requestAnimationFrame(frame); },
) {
  function frame(now: number) {
    let more = false;
    try { more = step(now); }
    catch (error) {
      console.error(error);
      stopped(reasonOf(error));
    }
    if (more) next(frame);
  }
  return frame;
}

/** Shows `text` in the page's top bar in place of the course's name. Text put straight into the panel around the bars
 *  would lie below the canvas, outside the window. Self-contained: the test runs it in a browser. */
export function showProblem(text: string) {
  for (const id of ['number','body']) document.getElementById(id)!.textContent = '';
  for (const id of ['side','slow','aim']) document.getElementById(id)!.hidden = true;
  document.querySelector('footer')!.hidden = true;
  document.getElementById('terrain')!.textContent = text;
}
