import type { Door } from './schema';

export function doorPose(door: Door, open: boolean, progress?: number) {
  const closed = door.closed * Math.PI / 180;
  const sliding = door.motion === 'sliding';
  const right = (door.openingSide ?? (sliding ? 'right' : 'left')) === 'right';
  const amount = progress ?? Number(open);
  if (sliding) {
    const shift = amount * door.len * (right ? 1 : -1);
    return { x: door.x + Math.cos(closed) * shift, y: door.y + Math.sin(closed) * shift, angle: closed, sign: 1 };
  }
  const pivot = right ? door.len : 0;
  const swing = (door.open - door.closed) * Math.PI / 180 * amount * (right ? -1 : 1) * (door.openingDirection === 'out' ? -1 : 1);
  return { x: door.x + Math.cos(closed) * pivot, y: door.y + Math.sin(closed) * pivot,
    angle: closed + swing, sign: right ? -1 : 1 };
}
