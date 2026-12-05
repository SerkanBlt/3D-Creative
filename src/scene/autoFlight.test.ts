import { Box3, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { doorPose } from '../project/doorPose';
import { migrateProject } from '../project/project';
import { planAutoFlight } from './autoFlight';

it('mevcut konumdan yükselir ve her zeminde sabit konumlu 360° balık gözü taraması oluşturur', () => {
  const project = migrateProject({
    version: 4, objects: [], doors: [], windows: [], walls: [], labels: [],
    floors: [{ x: 0, y: 0, w: 3, d: 3 }, { x: 4, y: 0, w: 3, d: 3 }],
  });
  const start = { x: 1, y: 1.6, z: 1, yaw: .3, pitch: 0 };
  const frames = planAutoFlight(project, start, new Box3(new Vector3(0, 0, 0), new Vector3(7, 2.6, 3)), []);
  expect(frames[0]).toEqual({ ...start, time: 0 });
  expect(frames[4].y).toBeGreaterThan(2.6);
  expect(frames[4].yaw - start.yaw).toBeCloseTo(Math.PI * 2);
  const scans = frames.filter(frame => frame.roomLens === 1);
  expect(scans).toHaveLength(10);
  for (const scan of [scans.slice(0, 5), scans.slice(5)]) {
    expect(new Set(scan.map(({ x, y, z }) => [x, y, z].join(','))).size).toBe(1);
    expect(scan[4].yaw - scan[0].yaw).toBeCloseTo(2 * Math.PI);
  }
  expect(scans[0].x).toBe(1.5);
  expect(scans[5].x).toBe(5.5);
  expect(frames.at(-1)?.roomLens).toBeUndefined();
});

it('sağ menteşe ve sol sürgü yönünü korur', () => {
  const base = { id: 'door-test', name: 'Kapı', x: 0, y: 0, len: 1, closed: 0, open: 90 };
  expect(doorPose({ ...base, openingSide: 'right' }, true)).toEqual({ x: 1, y: 0, angle: -Math.PI / 2, sign: -1 });
  expect(doorPose({ ...base, motion: 'sliding', openingSide: 'left' }, true).x).toBe(-1);
});
