import { Box3, Mesh, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { migrateProject } from '../project/project';
import { createPlan, disposePlan } from './geometry';

it('zemin köşesini 3D koordinata ve mobilya açısını doğru eksene taşır', () => {
  const project = migrateProject({
    version: 4, floors: [{ x: 2, y: 4, z: 1, w: 4, d: 2 }], walls: [], windows: [], doors: [],
    objects: [{ id: 1, name: 'Masa', x: 3, y: 5, z: 1, w: 2, d: 1, h: .8, a: 90, color: '#f0e0d0' }],
  });
  const plan = createPlan(project);
  expect(plan.children[0].position.toArray()).toEqual([4, .98, 5]);
  const mesh = plan.getObjectByName('Masa')!;
  const bounds = new Box3().setFromObject(mesh).getSize(new Vector3());
  expect(mesh.position.toArray()).toEqual([3, 1.4, 5]);
  expect(bounds.x).toBeCloseTo(1);
  expect(bounds.z).toBeCloseTo(2);
  disposePlan(plan);
});

it('bağlı pencerenin arkasında duvar yüzeyi bırakmaz', () => {
  const project = migrateProject({
    version: 4, floors: [], objects: [], doors: [], view: { wh: 2.6 },
    walls: [{ id: -1, x: 0, y: 0, w: 4, d: .2 }],
    windows: [{ id: 'win-new-1', hostId: -1, offset: 1, width: 2, sill: .8, height: 1 }],
  });
  const plan = createPlan(project);
  const probe = new Vector3(2, 1.2, .1);
  const solidAtProbe = plan.children.filter((mesh) => mesh instanceof Mesh && !mesh.material.transparent)
    .some(mesh => new Box3().setFromObject(mesh).containsPoint(probe));
  expect(solidAtProbe).toBe(false);
  expect(plan.children).toHaveLength(5);
  disposePlan(plan);
});

