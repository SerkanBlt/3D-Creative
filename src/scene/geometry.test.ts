import { Box3, DataTexture, Mesh, MeshPhysicalMaterial, Vector3, type BoxGeometry, type MeshStandardMaterial } from 'three';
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
  const glass = plan.children.at(-1) as Mesh<BoxGeometry, MeshPhysicalMaterial>;
  expect(glass.material).toBeInstanceOf(MeshPhysicalMaterial);
  expect(glass.material.transmission).toBeGreaterThan(0);
  expect(glass.castShadow).toBe(false);
  disposePlan(plan);
});


it('zemin dokusunu metre başına tekrarlar ve aynı yüzeyin GPU kaynaklarını paylaşır', () => {
  const project = migrateProject({
    version: 4, floors: [
      { x: 0, y: 0, w: 4, d: 2, surface: 'wood' },
      { x: 4, y: 0, w: 2, d: 2, surface: 'wood' },
    ], walls: [], windows: [], doors: [], objects: [],
  });
  const plan = createPlan(project);
  const [first, second] = plan.children as Mesh<BoxGeometry, MeshStandardMaterial>[];
  const uv = first.geometry.getAttribute('uv');
  expect(Math.max(...[8, 9, 10, 11].map(index => uv.getX(index)))).toBe(4);
  expect(Math.max(...[8, 9, 10, 11].map(index => uv.getY(index)))).toBe(2);
  expect(first.material).toBe(second.material);
  expect(first.receiveShadow).toBe(true);
  const texture = first.material.map!;
  let disposed = 0;
  texture.addEventListener('dispose', () => { disposed += 1; });
  expect(texture).toBeInstanceOf(DataTexture);
  disposePlan(plan);
  expect(disposed).toBe(1);
});
