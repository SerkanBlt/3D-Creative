import { Box3, DataTexture, Mesh, MeshPhysicalNodeMaterial, Raycaster, Vector3, type BoxGeometry, type MeshStandardNodeMaterial } from 'three/webgpu';
import { expect, it } from 'vitest';
import { migrateProject, newProject } from '../project/project';
import { createPlan, disposePlan } from './geometry';
import { createEditor, updateEditor } from '../project/editor';
import type { CylinderGeometry } from 'three/webgpu';

it('yeni silindirin iki tabanı da daireseldir ve yan yüzeyi yumuşak gölgelenir', () => {
  const { project } = updateEditor(createEditor(newProject()), { type: 'add', shape: 'cylinder' }).current;
  const plan = createPlan(project);
  const mesh = plan.children[0] as Mesh<CylinderGeometry, MeshStandardNodeMaterial>;
  expect(mesh.geometry.parameters.radialSegments).toBeGreaterThanOrEqual(96);
  expect(mesh.material.flatShading).toBe(false);
  const positions = mesh.geometry.getAttribute('position');
  const sides = mesh.geometry.groups[0];
  for (let i = 0; i < sides.count; i++) {
    const vertex = mesh.geometry.index!.getX(i);
    const point = new Vector3().fromBufferAttribute(positions, vertex).multiply(mesh.scale);
    expect(Math.hypot(point.x, point.z)).toBeCloseTo(.5);
  }
  disposePlan(plan);
});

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
  const probe = new Vector3(1.5, 1.2, .1);
  const solidAtProbe = plan.children.filter((mesh) => mesh instanceof Mesh && !mesh.material.transparent)
    .some(mesh => new Box3().setFromObject(mesh).containsPoint(probe));
  expect(solidAtProbe).toBe(false);
  const panes = plan.children.filter(mesh => mesh instanceof Mesh && mesh.material instanceof MeshPhysicalNodeMaterial);
  expect(panes).toHaveLength(2);
  expect(plan.children.filter(mesh => mesh.userData.selection?.kind === 'windows')).toHaveLength(10);
  const glass = panes[0] as Mesh<BoxGeometry, MeshPhysicalNodeMaterial>;
  expect(glass.material).toBeInstanceOf(MeshPhysicalNodeMaterial);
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
  const [first, second] = plan.children as Mesh<BoxGeometry, MeshStandardNodeMaterial>[];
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

it.each(['sofa', 'table', 'chair', 'bed', 'cabinet'] as const)(
  'katalog modeli %s düzenlenmiş boyutları, dönüşü ve seçim kimliğini kullanır', model => {
    const project = migrateProject({
      version: 4, floors: [], walls: [], windows: [], doors: [],
      objects: [{ id: 7, name: 'Katalog öğesi', model, x: 3, y: 5, z: .2,
        w: 2, d: 1, h: 1.5, a: 90, color: '#668975' }],
    });
    const plan = createPlan(project);
    const bounds = new Box3().setFromObject(plan);
    const size = bounds.getSize(new Vector3());
    expect(plan.children.length).toBeGreaterThan(2);
    expect(plan.children.every(mesh => mesh.userData.selection === 7)).toBe(true);
    expect(size.x).toBeCloseTo(1);
    expect(size.z).toBeCloseTo(2);
    expect(size.y).toBeCloseTo(1.5);
    expect(bounds.min.y).toBeCloseTo(.2);
    disposePlan(plan);
  },
);

it('tanınmayan katalog modelini eski silindir geometrisiyle görüntüler', () => {
  const project = migrateProject({
    version: 4, floors: [], walls: [], windows: [], doors: [],
    objects: [{ id: 1, name: 'Eski tabure', model: 'future-model', shape: 'cylinder', x: 0, y: 0,
      w: .35, d: .35, h: .6, a: 0, color: '#668975' }],
  });
  const plan = createPlan(project);
  expect(plan.children).toHaveLength(1);
  expect((plan.children[0] as Mesh).geometry.type).toBe('CylinderGeometry');
  expect(project.objects[0].model).toBe('future-model');
  disposePlan(plan);
});

it('dolabın seçilen sayıda kanadı vardır ve kapaklar açılınca öne çıkar', () => {
  const project = migrateProject({
    version: 4, floors: [], walls: [], windows: [], doors: [],
    objects: [{ id: 4, name: 'Dolap', model: 'cabinet', cabinetDoors: 3, cabinetOpen: true, x: 0, y: 0,
      w: 1.2, d: .54, h: 1.95, a: 0, color: '#9b8266' }],
  });
  const plan = createPlan(project);
  const leaves = plan.children.filter(mesh => mesh.userData.opening);
  expect(leaves).toHaveLength(3);
  expect(leaves.every(leaf => Math.abs(leaf.rotation.y) > 1 && leaf.userData.opening.target === 1)).toBe(true);
  expect(new Box3().setFromObject(plan).max.z).toBeGreaterThan(.27);
  disposePlan(plan);
});

it('duvara bağlı kapı gerçek geçiş boşluğu açar ve pencere bölümleri ayrı cam taşır', () => {
  const project = migrateProject({
    version: 4, floors: [], objects: [], view: { wh: 2.6 },
    walls: [{ id: -1, x: 0, y: 0, w: 4, d: .2 }],
    doors: [{ id: 'door-test', hostId: -1, offset: .4, x: 0, y: 0, len: .8, closed: 0, open: 90, isOpen: true }],
    windows: [{ id: 'window-grid', x: 0, y: 4, w: 3, d: .15, sill: .6, height: 1.2,
      motion: 'hinged', grid: { rows: [2, 1], columns: [1, 2, 1] } }],
  });
  const plan = createPlan(project);
  const probe = new Vector3(.8, 1, .1);
  expect(plan.children.filter(mesh => mesh.userData.selection?.kind === 'walls')
    .some(mesh => new Box3().setFromObject(mesh).containsPoint(probe))).toBe(false);
  const glass = plan.children.filter(mesh => mesh instanceof Mesh && mesh.material instanceof MeshPhysicalNodeMaterial);
  expect(glass).toHaveLength(6);
  expect(glass.every(mesh => mesh.userData.selection.kind === 'windows')).toBe(true);
  disposePlan(plan);
});

it('buzdolabının ayrı kapaklarını ve fırının aşağı açılan kapağını canlandırır', () => {
  const project = migrateProject({
    version: 4, floors: [], walls: [], windows: [], doors: [],
    objects: [
      { id: 1, name: 'Buzdolabı', model: 'fridge', x: 0, y: 0, z: 0, w: .7, d: .68, h: 1.84, a: 0,
        color: '#c2c9cb', applianceLeaves: [false, true] },
      { id: 2, name: 'Fırın', model: 'oven', x: 2, y: 0, z: 0, w: .6, d: .6, h: .64, a: 0,
        color: '#808993', applianceLeaves: [true] },
    ],
  });
  const plan = createPlan(project);
  const motions = plan.children.filter(mesh => mesh.userData.opening);
  expect(motions.map(mesh => mesh.userData.opening.target)).toEqual([0, 1, 1]);
  expect(motions[1].rotation.y).toBeGreaterThan(1);
  expect(motions[2].rotation.x).toBeGreaterThan(1);
  disposePlan(plan);
});

it.each(['cabinet', 'fridge', 'washer', 'dryer', 'oven', 'microwave', 'dishwasher', 'shower'])(
  'açılan %s modelinin iç hacmini gövdeyle doldurmaz', model => {
    const project = migrateProject({
      version: 4, floors: [], walls: [], windows: [], doors: [], labels: [],
      objects: [{ id: 1, name: model, model, x: 0, y: 0, z: 0, w: 1, d: 1, a: 0, h: 1,
        color: '#ccddee', cabinetOpen: true, applianceLeaves: [true, true] }],
    });
    const plan = createPlan(project);
    const interior = new Vector3(0, .66, 0);
    expect(plan.children.some(part => new Box3().setFromObject(part).containsPoint(interior))).toBe(false);
    expect(plan.children.some(part => part.userData.furnitureLeaf === 0)).toBe(true);
    disposePlan(plan);
  },
);

it.each(['fridge', 'washer'])('%s menteşe tarafını ve kolu birlikte değiştirir', model => {
  const make = (side: 'left' | 'right') => createPlan(migrateProject({
    version: 4, floors: [], walls: [], windows: [], doors: [], labels: [],
    objects: [{ id: 1, name: model, model, fridgeHinge: side, washerHinge: side,
      x: 0, y: 0, z: 0, w: 1, d: 1, a: 0, h: 1, color: '#ccddee' }],
  }));
  for (const side of ['left', 'right'] as const) {
    const plan = make(side);
    const leaf = plan.children.find(part => part.userData.opening)!;
    const handle = plan.children.filter(part => part.userData.furnitureLeaf === 0).at(-1)!;
    const sign = side === 'left' ? 1 : -1;
    expect(sign * handle.position.x).toBeGreaterThan(.2);
    const closed = handle.position.z;
    leaf.userData.opening.apply(.5);
    expect(handle.position.z).toBeGreaterThan(closed);
    expect(-sign * leaf.rotation.y).toBeGreaterThan(.1);
    disposePlan(plan);
  }
});

it('oval duşakabin tabanını çeyrek daire çizer ve kanadı sağa/sola kaydırır', () => {
  for (const showerSlide of ['left', 'right'] as const) {
    const plan = createPlan(migrateProject({
      version: 4, floors: [], walls: [], windows: [], doors: [], labels: [],
      objects: [{ id: 1, name: 'Duşakabin', model: 'shower', showerType: 'oval', showerSlide,
        x: 0, y: 0, z: 0, w: 1, d: 1, a: 0, h: 2, color: '#ccddee' }],
    }));
    plan.updateMatrixWorld(true);
    const ray = new Raycaster(new Vector3(.45, 1, .45), new Vector3(0, -1, 0));
    expect(ray.intersectObject(plan.children[0])).toHaveLength(0);
    ray.ray.origin.set(0, 1, 0);
    expect(ray.intersectObject(plan.children[0]).length).toBeGreaterThan(0);
    const leaf = plan.children.find(part => part.userData.opening)!;
    const from = leaf.position.x;
    leaf.userData.opening.apply(1);
    expect((leaf.position.x - from) * (showerSlide === 'right' ? 1 : -1)).toBeGreaterThan(.15);
    disposePlan(plan);
  }
});

it.each([['top', 2], ['bottom', 2], ['sideBySide', 2], ['multi', 4], ['undercounter', 1]])(
  '%s buzdolabında doğru sayıda açılabilir bölüm oluşturur', (fridgeType, count) => {
    const plan = createPlan(migrateProject({
      version: 4, floors: [], walls: [], windows: [], doors: [], labels: [],
      objects: [{ id: 1, name: 'Buzdolabı', model: 'fridge', fridgeType,
        x: 0, y: 0, z: 0, w: 1, d: 1, a: 0, h: 1, color: '#ccddee' }],
    }));
    expect(plan.children.filter(part => part.userData.opening)).toHaveLength(count);
    disposePlan(plan);
  },
);

it('yuvarlak masaya silindirik tabla, koltuk tiplerine ayrı oturma minderleri çizer', () => {
  const objects = [
    { model: 'table', tableType: 'round' },
    { model: 'sofa', sofaType: 'single' },
    { model: 'sofa', sofaType: 'double' },
    { model: 'sofa', sofaType: 'triple' },
  ].map((item, index) => ({
    ...item, id: index + 1, name: 'Öğe ' + index, x: index * 2, y: 0, z: 0,
    w: 1, d: 1, h: 1, a: 0, color: '#ccddee',
  }));
  const plan = createPlan(migrateProject({ version: 4, floors: [], walls: [], windows: [], doors: [], labels: [], objects }));
  const tableTop = plan.children.find(part => part.userData.selection === 1 && part.position.y > .9) as Mesh;
  expect(tableTop.geometry.type).toBe('CylinderGeometry');
  for (const [index, count] of [1, 2, 3].entries()) {
    const seats = plan.children.filter(part => part.userData.selection === index + 2 && part.position.y === .355);
    expect(seats).toHaveLength(count);
  }
  disposePlan(plan);
});

it('gizlenen mobilya ve mimari öğelerin sahneye ağ eklemesini engeller', () => {
  const source = {
    version: 4, labels: [], view: { wh: 2.6 },
    floors: [{ x: 0, y: 0, w: 4, d: 4, hidden: true }],
    walls: [{ id: -1, x: 0, y: 0, w: 4, d: .15, hidden: true }],
    doors: [{ id: 'door', name: 'Kapı', x: 0, y: 0, len: 1, open: 90, closed: 0, hidden: true }],
    windows: [{ id: 'window', name: 'Pencere', x: 2, y: 0, w: 1, d: .15, sill: .8, height: 1, hidden: true }],
    objects: [{ id: 1, name: 'Kutu', x: 2, y: 2, w: 1, d: 1, h: 1, a: 0, color: '#ccddee', hidden: true }],
  };
  const plan = createPlan(migrateProject(source));
  expect(plan.children).toHaveLength(0);
  disposePlan(plan);
});

it('duvar yüksekliği sınırını yalnızca daha uzun duvarlara uygular', () => {
  const project = migrateProject({
    version: 4, floors: [], windows: [], doors: [], labels: [], objects: [],
    walls: [1.7, 2.6].map((h, index) => ({ id: -1 - index, x: 0, y: index, w: 4, d: .15, h })),
    view: { wh: 2.6 },
  });
  for (const [limit, expected] of [[2, [1.7, 2]], [1.5, [1.5, 1.5]], [2.6, [1.7, 2.6]]] as const) {
    const plan = createPlan({ ...project, view: { ...project.view, wh: limit } });
    expect(plan.children).toHaveLength(2);
    plan.children.forEach((mesh, index) => {
      expect(new Box3().setFromObject(mesh).getSize(new Vector3()).y).toBeCloseTo(expected[index]);
    });
    disposePlan(plan);
  }
});

it.each(['ellipse', 'semicircle', 'lShape'])('%s zeminin biçimini ve rengini çizer', shape => {
  const floor = { x: 0, y: 0, z: 0, w: 4, d: 4, surface: 'marble', color: '#527c94', shape };
  const project = migrateProject({ version: 4, floors: [floor], walls: [], objects: [], windows: [], doors: [], labels: [] });
  const plan = createPlan(project);
  plan.updateMatrixWorld(true);
  const mesh = plan.children[0] as Mesh<BoxGeometry, MeshStandardNodeMaterial>;
  expect(mesh.material.color.getHexString()).toBe('527c94');
  expect(mesh.material.map).not.toBeNull();
  const ray = new Raycaster(new Vector3(3.9, 2, 3.9), new Vector3(0, -1, 0));
  expect(ray.intersectObject(mesh)).toHaveLength(0);
  ray.ray.origin.set(1.5, 2, 1.5);
  expect(ray.intersectObject(mesh).length).toBeGreaterThan(0);
  disposePlan(plan);
});
