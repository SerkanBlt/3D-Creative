import { Box3, Matrix4, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { flyWithCollision, isClear, type FlightCollider } from './flightCollision';

function collider(bounds: Box3, matrix = new Matrix4()): FlightCollider {
  const inverse = matrix.clone().invert();
  return { bounds, worldBounds: bounds.clone().applyMatrix4(matrix),
    scale: new Vector3().setFromMatrixScale(matrix), worldToLocal: point => point.applyMatrix4(inverse) };
}

it('ince bir duvarı hızlı harekette atlamaz ve çapraz harekette duvar boyunca kayar', () => {
  const wall = collider(new Box3(new Vector3(0, 0, -5), new Vector3(.08, 3, 5)));
  const destination = flyWithCollision(new Vector3(-1, 1.5, 0), new Vector3(2, 0, 1), [wall]);
  expect(destination.x).toBeLessThanOrEqual(-.16);
  expect(destination.z).toBeCloseTo(1);
  expect(isClear(destination, [wall])).toBe(true);
});

it('dönmüş kanadın gerçek yönünü izler ve kameranın iç içe kalmasına izin vermez', () => {
  const door = collider(new Box3(new Vector3(-.5, 0, -.02), new Vector3(.5, 2, .02)),
    new Matrix4().makeRotationY(Math.PI / 4));
  expect(isClear(new Vector3(.3, 1, .3), [door])).toBe(true);
  expect(isClear(new Vector3(0, 1, 0), [door])).toBe(false);
  expect(isClear(flyWithCollision(new Vector3(0, 1, 0), new Vector3(.6, 0, .6), [door]), [door])).toBe(true);
});
