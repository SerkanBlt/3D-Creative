import { Box3, Vector3 } from 'three';
import type { FlightFrame, FlightPose } from '../project/flight';
import type { Project } from '../project/schema';
import { cameraRadius, isClear, type FlightCollider } from './flightCollision';

const yawToward = (x: number, z: number, targetX: number, targetZ: number) => Math.atan2(x - targetX, z - targetZ);

export function planAutoFlight(project: Project, start: FlightPose, bounds: Box3, colliders: FlightCollider[]) {
  const frames: FlightFrame[] = [{ ...start, time: 0 }];
  const ceiling = Math.max(start.y + 1.5, bounds.max.y + .85);
  const center = bounds.getCenter(new Vector3());
  const append = (pose: FlightPose, ms: number) => {
    frames.push({ ...pose, time: frames.at(-1)!.time + Math.max(700, Math.round(ms)) });
  };
  const path = (pose: FlightPose, minimum: number) => {
    const last = frames.at(-1)!;
    append(pose, Math.max(minimum, Math.hypot(last.x - pose.x, last.y - pose.y, last.z - pose.z) * 890));
  };
  const columnClear = (x: number, y: number, z: number) => {
    const point = new Vector3(x, y, z);
    return isClear(point, colliders) && !colliders.some(({ worldBounds }) =>
      worldBounds.max.y > y && worldBounds.min.y < ceiling
      && x > worldBounds.min.x - cameraRadius && x < worldBounds.max.x + cameraRadius
      && z > worldBounds.min.z - cameraRadius && z < worldBounds.max.z + cameraRadius);
  };

  for (let quarter = 1; quarter <= 4; quarter += 1) {
    const t = quarter / 4;
    append({ ...start, y: start.y + (ceiling - start.y) * t, yaw: start.yaw + quarter * Math.PI / 2,
      pitch: start.pitch + (-.48 - start.pitch) * t }, 1550);
  }

  const floors = project.floors.filter(floor => !floor.hidden);
  const areas = project.labels.map(([x, z]) => {
      const floor = floors.find(item => x >= item.x && x <= item.x + item.w && z >= item.y && z <= item.y + item.d);
      return { x, z, y: (floor?.z ?? 0) + 1.55, w: Math.min(floor?.w ?? 2, 3), d: Math.min(floor?.d ?? 2, 3) };
  });
  for (const floor of floors) {
    const labeled = project.labels.some(([x, z]) => x >= floor.x && x <= floor.x + floor.w && z >= floor.y && z <= floor.y + floor.d);
    if (!labeled) areas.push({ x: floor.x + floor.w / 2, z: floor.y + floor.d / 2, y: floor.z + 1.55,
      w: floor.w, d: floor.d });
  }
  if (!areas.length) areas.push({ x: center.x, z: center.z, y: start.y, w: 2, d: 2 });

  for (const room of areas) {
    const points = [[0, 0], [-.32, -.28], [.32, -.28], [-.32, .28], [.32, .28]];
    const edge = points.map(([x, z]) => ({ x: room.x + x * room.w, z: room.z + z * room.d }))
      .find(point => columnClear(point.x, room.y, point.z));
    if (!edge) continue;
    const yaw = edge.x === room.x && edge.z === room.z ? frames.at(-1)!.yaw : yawToward(edge.x, edge.z, room.x, room.z);
    const last = frames.at(-1)!;
    path({ ...last, y: ceiling, pitch: -.48 }, 1350);
    path({ x: edge.x, y: ceiling, z: edge.z, yaw, pitch: -.48 }, 1500);
    path({ x: edge.x, y: room.y, z: edge.z, yaw: yaw - Math.PI / 4, pitch: -.14 }, 1650);
    const scan = { x: edge.x, y: room.y, z: edge.z, yaw: yaw - Math.PI / 4, pitch: -.14 };
    append({ ...scan, roomLens: 1 }, 900);
    for (let quarter = 1; quarter <= 4; quarter += 1) {
      append({ ...scan, yaw: scan.yaw + quarter * Math.PI / 2, roomLens: 1 }, 1700);
    }
    append({ ...scan }, 900);
  }
  return frames;
}
