import { Euler, Matrix4, Vector3 } from 'three';
import type { Pose, Target } from '../project/motion';

const rad = Math.PI / 180;

export function motionMatrix({base, frame, motion}: Target, p: Pose) {
  const pivot = motion?.pivot ?? 'origin';
  const origin = new Vector3(base.x,base.z,base.y);
  const anchor = pivot === 'origin' ? origin.clone() : new Vector3(
    frame.x, frame.z + frame.h * (pivot === 'top' ? 1 : pivot === 'center' ? .5 : 0), frame.y);
  const angle = frame.a * rad;
  // Scale in the object's original local axes, including pre-rotated furniture.
  return new Matrix4().makeRotationFromEuler(new Euler(p.rx*rad,-p.rz*rad,p.ry*rad))
    .setPosition(new Vector3(p.x,p.z,p.y).sub(origin).add(anchor))
    .multiply(new Matrix4().makeRotationY(-angle))
    .scale(new Vector3((p.w??frame.w)/frame.w,(p.h??frame.h)/frame.h,(p.d??frame.d)/frame.d))
    .multiply(new Matrix4().makeRotationY(angle))
    .multiply(new Matrix4().makeTranslation(-anchor.x,-anchor.y,-anchor.z));
}
