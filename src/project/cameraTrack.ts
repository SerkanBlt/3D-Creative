import { insertPose, round, type Motion, type Pose } from './motion';

/** Plan position and height in metres, pitch (rx) and yaw (rz) in degrees. */
export type CameraView = Pick<Pose, 'x'|'y'|'z'|'rx'|'rz'>;

// Adds a camera point, or replaces the view of the point already at this time.
export function addView(track: Motion|undefined, time: number, view: CameraView): Motion {
  const next = insertPose(track ?? {keys:[],repeat:'once'}, time, {...view, ry:0});
  // Turn the short way between neighbouring points, also across ±180°.
  for (let i = 1; i < next.keys.length; i++) {
    const before = next.keys[i-1].rz, turn = next.keys[i].rz - before;
    next.keys[i].rz = round(before + turn - 360 * Math.round(turn / 360));
  }
  return next;
}
