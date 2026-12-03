import { expect, it } from 'vitest';
import { parseFlight, sampleFlight } from './flight';

const pose = { x: 0, y: 1.6, z: 2, yaw: 3.12, pitch: 0 };
const frames = [{ ...pose, time: 0 }, { ...pose, x: 4, yaw: -3.12, pitch: .4, time: 1000 }];

it('rotayı doğrular ve 180 derece sınırında kısa yönde döndürür', () => {
  const recording = parseFlight(JSON.stringify({ format: 'daire-camera-route', version: 1, frames }));
  const middle = sampleFlight(recording.frames, 500);
  expect(middle.x).toBe(2);
  expect(middle.pitch).toBeCloseTo(.2);
  expect(Math.abs(middle.yaw)).toBeCloseTo(Math.PI);
  expect(sampleFlight(recording.frames, -200).x).toBe(0);
  expect(sampleFlight(recording.frames, 2000).x).toBe(4);
});

it.each([
  [frames[1], frames[0]], [frames[0], { ...frames[1], time: 0 }],
  [frames[0], { ...frames[1], pitch: 2 }], [frames[0], { ...frames[1], x: null }],
])('geçersiz uçuş anahtar karelerini reddeder (%#)', (...badFrames) => {
  expect(() => parseFlight(JSON.stringify({ format: 'daire-camera-route', version: 1, frames: badFrames }))).toThrow();
});
