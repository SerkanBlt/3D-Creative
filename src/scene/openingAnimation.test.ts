import { afterEach, expect, it, vi } from 'vitest';
import { OpeningAnimation } from './openingAnimation';

afterEach(() => vi.unstubAllGlobals());

it('kapı ve pencereyi ara konumdan hedefe taşır', () => {
  let tick: FrameRequestCallback = () => {};
  vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) => { tick = draw; return 1; });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  const render = vi.fn();
  const animation = new OpeningAnimation(render);
  const door = vi.fn();
  const window = vi.fn();
  const motions = (angle: number, open: number) => [
    { key: 'door:1', target: angle, rotate: true, apply: door },
    { key: 'window:1', target: open, apply: window },
  ];
  animation.apply(motions(0, 0), false);
  const start = performance.now();
  animation.apply(motions(Math.PI / 2, 1), true);
  tick(start + 190);
  expect(door.mock.lastCall?.[0]).toBeCloseTo(Math.PI / 4, 1);
  expect(window.mock.lastCall?.[0]).toBeCloseTo(.5, 1);
  tick(start + 400);
  expect(door).toHaveBeenLastCalledWith(Math.PI / 2);
  expect(window).toHaveBeenLastCalledWith(1);
  expect(render).toHaveBeenCalledTimes(2);
  animation.dispose();
});

it('kapının uzun açılışı sürerken kısa mobilya animasyonunu tamamlar', () => {
  let tick: FrameRequestCallback = () => {};
  vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) => { tick = draw; return 1; });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  const animation = new OpeningAnimation(vi.fn());
  const door = vi.fn();
  const cabinet = vi.fn();
  const motions = (target: number) => [
    { key: 'door', duration: 1150, target, apply: door },
    { key: 'cabinet', target, apply: cabinet },
  ];
  animation.apply(motions(0), false);
  const start = performance.now();
  animation.apply(motions(1), true);
  tick(start + 400);
  expect(door.mock.lastCall?.[0]).toBeGreaterThan(0);
  expect(door.mock.lastCall?.[0]).toBeLessThan(.5);
  expect(cabinet).toHaveBeenLastCalledWith(1);
  tick(start + 1200);
  expect(door).toHaveBeenLastCalledWith(1);
});
