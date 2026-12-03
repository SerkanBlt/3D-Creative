import { Box3, Vector3 } from 'three';

export const cameraRadius = .16;
export interface FlightCollider {
  bounds: Box3;
  worldBounds: Box3;
  worldToLocal: (point: Vector3) => Vector3;
  scale: Vector3;
}

function penetration(point: Vector3, colliders: FlightCollider[]) {
  let depth = 0;
  for (const { bounds, worldBounds, worldToLocal, scale } of colliders) {
    if (worldBounds.distanceToPoint(point) >= cameraRadius) continue;
    const local = worldToLocal(point.clone());
    const nearest = bounds.clampPoint(local, new Vector3());
    const distance = bounds.containsPoint(local)
      ? -Math.min((local.x - bounds.min.x) * scale.x, (bounds.max.x - local.x) * scale.x,
        (local.y - bounds.min.y) * scale.y, (bounds.max.y - local.y) * scale.y,
        (local.z - bounds.min.z) * scale.z, (bounds.max.z - local.z) * scale.z)
      : nearest.sub(local).multiply(scale).length();
    depth = Math.max(depth, cameraRadius - distance);
  }
  return depth;
}

export function isClear(point: Vector3, colliders: FlightCollider[]) {
  return penetration(point, colliders) === 0;
}

export function flyWithCollision(position: Vector3, movement: Vector3, colliders: FlightCollider[]) {
  const point = position.clone();
  const steps = Math.max(1, Math.ceil(movement.length() / (cameraRadius / 2)));
  const step = movement.clone().divideScalar(steps);
  const next = new Vector3();
  let depth = penetration(point, colliders);
  for (let i = 0; i < steps; i += 1) {
    for (const axis of ['x', 'y', 'z'] as const) {
      if (!step[axis]) continue;
      next.copy(point);
      next[axis] += step[axis];
      const nextDepth = penetration(next, colliders);
      if (nextDepth === 0 || nextDepth < depth - 1e-9) {
        point[axis] = next[axis];
        depth = nextDepth;
      }
    }
  }
  return point;
}
