/** A single outstanding callback, only while a visible surface has work. */
export function renderLoop(draw: (ms: number) => boolean, fps = 30) {
  let pending: number | undefined;
  let last = -Infinity;
  let paused = true;

  function request() {
    if (!paused && pending === undefined) pending = requestAnimationFrame(tick);
  }
  function tick(ms: number) {
    pending = undefined;
    if (paused) return;
    if (ms - last < 1000 / fps - 1) return request();
    last = ms;
    if (draw(ms)) request();
  }
  function pause(value: boolean) {
    if (paused === value) return;
    paused = value;
    if (paused) {
      if (pending !== undefined) cancelAnimationFrame(pending);
      pending = undefined;
    } else {
      last = -Infinity;
      request();
    }
  }
  return { request, pause };
}
