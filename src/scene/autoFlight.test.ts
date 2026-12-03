import { Box3, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { doorPose } from '../project/doorPose';
import { migrateProject } from '../project/project';
import { planAutoFlight } from './autoFlight';

it('mevcut konumdan yükselir ve her zeminde sabit konumlu 90° tarama oluşturur', () => {
  const project = migrateProject({
    version: 4, objects: [], doors: [], windows: [], walls: [], labels: [],
    floors: [{ x: 0, y: 0, w: 3, d: 3 }, { x: 4, y: 0, w: 3, d: 3 }],
  });
  const start = { x: 1, y: 1.6, z: 1, yaw: .3, pitch: 0 };
  const frames = planAutoFlight(project, start, new Box3(new Vector3(0, 0, 0), new Vector3(7, 2.6, 3)), []);
  expect(frames[0]).toEqual({ ...start, time: 0 });
  expect(frames[4].y).toBeGreaterThan(2.6);
  expect(frames[4].yaw - start.yaw).toBeCloseTo(Math.PI * 2);
  const scans = frames.filter((frame, i) => i > 0 && frame.time - frames[i - 1].time === 2500);
  expect(scans).toHaveLength(2);
  expect(scans[0].x).toBeLessThan(3);
  expect(scans[1].x).toBeGreaterThan(4);
});

it('sağ menteşe ve sol sürgü yönünü korur', () => {
  const base = { id: 'door-test', name: 'Kapı', x: 0, y: 0, len: 1, closed: 0, open: 90 };
  expect(doorPose({ ...base, openingSide: 'right' }, true)).toEqual({ x: 1, y: 0, angle: -Math.PI / 2, sign: -1 });
  expect(doorPose({ ...base, motion: 'sliding', openingSide: 'left' }, true).x).toBe(-1);
});
