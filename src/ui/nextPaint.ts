export function nextPaint() {
  return new Promise<void>(resolve => {
    let frame = 0;
    const complete = () => {
      window.clearTimeout(timeout);
      window.cancelAnimationFrame(frame);
      resolve();
    };
    const timeout = window.setTimeout(complete, 100);
    frame = window.requestAnimationFrame(() => { frame = window.requestAnimationFrame(complete); });
  });
}
