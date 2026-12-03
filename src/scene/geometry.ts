import {
  BoxGeometry, CylinderGeometry, Group, Mesh, type MeshStandardMaterial,
} from 'three';
import type { Footprint, Project } from '../project/schema';
import { isFurnitureModel } from '../project/furnitureCatalog';
import { addFurnitureModel } from './furnitureModels';
import type { Selection } from '../project/architecture';
import { doorMaterials, materialColor } from '../project/materials';
import { applySurfaceUV, createPlanMaterials } from './surfaces';
import type { OpeningMotion } from './openingAnimation';
import { partition, windowLayout } from '../project/windowLayout';

export function center(area: Footprint) {
  return [area.x + area.w / 2, area.y + area.d / 2] as const;
}

export function createPlan(project: Project) {
  const plan = new Group();
  const materials = createPlanMaterials();
  function box(area: Footprint, bottom: number, height: number, material: MeshStandardMaterial, selection: Selection) {
    if (height <= 0) return;
    const geometry = new BoxGeometry(area.w, height, area.d);
    if (material.map) applySurfaceUV(geometry, area.w, height, area.d);
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = !material.transparent;
    const [x, y] = center(area);
    mesh.position.set(x, bottom + height / 2, y);
    mesh.userData.selection = selection;
    plan.add(mesh);
    return mesh;
  }

  for (const [index, floor] of project.floors.entries()) {
    const mesh = box(floor, floor.z - .04, .04, materials.floor(floor.surface), { kind: 'floors', index });
    if (mesh) mesh.castShadow = false;
  }
  for (const [wallIndex, wall] of project.walls.entries()) {
    const selection = { kind: 'walls', index: wallIndex } as const;
    const height = Math.min(project.view.wh, wall.h ?? 2.6);
    const windows = project.windows.filter(window => window.hostId === wall.id && !window.hidden);
    const vertical = wall.d > wall.w;
    const length = vertical ? wall.d : wall.w;
    const spans = [
      ...windows.map(window => {
        const start = vertical ? window.y - wall.y : window.x - wall.x;
        return { start, end: start + (vertical ? window.d : window.w), lower: window.sill, upper: window.sill + window.height };
      }),
      ...project.doors.filter(door => door.hostId === wall.id && !door.hidden).map(door => {
        const start = door.offset ?? 0;
        const lower = Math.max(0, (door.z ?? 0) - wall.z);
        return { start, end: start + door.len, lower, upper: lower + (door.h ?? 2.15) };
      }),
    ];
    const boundaries = [...new Set([0, length, ...spans.flatMap(span => [span.start, span.end])]
      .map(boundary => Math.min(length, Math.max(0, boundary))))].sort((a, b) => a - b);
    for (let index = 1; index < boundaries.length; index += 1) {
      const start = boundaries[index - 1];
      const end = boundaries[index];
      const midpoint = (start + end) / 2;
      const cuts = spans.filter(span => midpoint >= span.start && midpoint < span.end)
        .sort((a, b) => a.lower - b.lower);
      const area = vertical ? { ...wall, y: wall.y + start, d: end - start }
        : { ...wall, x: wall.x + start, w: end - start };
      let bottom = 0;
      for (const cut of cuts) {
        box(area, wall.z + bottom, Math.min(height, cut.lower) - bottom, materials.solid(wall.color ?? '#f6f3eb', wall.covering), selection);
        bottom = Math.max(bottom, cut.upper);
      }
      box(area, wall.z + bottom, height - bottom, materials.solid(wall.color ?? '#f6f3eb', wall.covering), selection);
    }
  }
  for (const [index, window] of project.windows.entries()) {
    if (window.hidden) continue;
    const [x, y] = center(window);
    const host = project.walls.find(wall => wall.id === window.hostId);
    const vertical = host ? host.d > host.w : window.d > window.w;
    const glass = vertical ? { ...window, x: x - .015, w: .03 }
      : { ...window, y: y - .015, d: .03 };
    const height = Math.min(window.height, Math.min(project.view.wh, host?.h ?? Infinity) - window.sill);
    if (height <= 0) continue;
    const { rows, columns } = windowLayout(window);
    const length = vertical ? glass.d : glass.w;
    const bays = partition(columns, length);
    const levels = partition(rows, window.height);
    const bottom = (host?.z ?? 0) + window.sill;
    const selection = { kind: 'windows', index } as const;
    const material = materials.glass('#b4dbe7', window.covering);
    const frame = materials.solid('#dad8cf');
    const hinged = window.motion === 'hinged';
    const sashParts: Mesh[] = [];
    for (const [column, bay] of bays.entries()) {
      for (const level of levels) {
        const rowBottom = window.height - level.start - level.size;
        const h = Math.min(level.size, height - rowBottom);
        if (h <= 0) continue;
        const sill = bottom + rowBottom;
        const trim = Math.min(.038, bay.size * .22, h * .2);
        const track = column === 0 && !hinged ? -.022 : 0;
        const piece = (from: number, width: number, z: number, partHeight: number, surface: MeshStandardMaterial) => {
          const start = bay.start + from;
          const area = vertical ? { ...glass, x: glass.x + track, y: glass.y + start, d: width }
            : { ...glass, x: glass.x + start, y: glass.y + track, w: width };
          const mesh = box(area, z, partHeight, surface, selection);
          if (mesh && column === 0) sashParts.push(mesh);
        };
        piece(trim, bay.size - 2 * trim, sill + trim, h - 2 * trim, material);
        piece(0, bay.size, sill, trim, frame);
        piece(0, bay.size, sill + h - trim, trim, frame);
        piece(0, trim, sill + trim, h - 2 * trim, frame);
        piece(bay.size - trim, trim, sill + trim, h - 2 * trim, frame);
      }
    }
    const pivotX = vertical ? x : glass.x;
    const pivotZ = vertical ? glass.y : y;
    const starts = sashParts.map(part => part.position.clone());
    const target = Number(window.isOpen === true);
    const apply = (value: number) => {
      const angle = hinged ? value * Math.PI * (vertical ? -.46 : .46) : 0;
      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      const slide = hinged ? 0 : bays[0].size * value;
      sashParts.forEach((part, i) => {
        const start = starts[i];
        const dx = start.x - pivotX;
        const dz = start.z - pivotZ;
        part.position.x = pivotX + dx * cosine - dz * sine + (vertical ? 0 : slide);
        part.position.z = pivotZ + dx * sine + dz * cosine + (vertical ? slide : 0);
        part.rotation.y = -angle;
      });
    };
    if (sashParts[0]) sashParts[0].userData.opening = {
      key: 'window:' + window.id + (hinged ? ':hinged' : ':sliding'), target, apply,
    } satisfies OpeningMotion;
    apply(target);
  }
  for (const [index, door] of project.doors.entries()) {
    const host = project.walls.find(wall => wall.id === door.hostId);
    const cut = host ? Math.min(project.view.wh, host.h ?? 2.6) + host.z - (door.z ?? 0) : project.view.wh;
    const height = Math.min(cut, door.h ?? 2.15);
    if (door.hidden || height <= 0) continue;
    const finish = door.finish ?? (door.glass ? 'glass' : 'oak');
    const color = materialColor(doorMaterials, finish, 'oak');
    const material = finish === 'glass' ? materials.glass(color) : materials.solid(color, door.covering);
    const geometry = new BoxGeometry(door.len, height, .04);
    if (material.map) applySurfaceUV(geometry, door.len, height, .04);
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = !material.transparent;
    const sliding = door.motion === 'sliding';
    const target = sliding ? Number(door.isOpen !== false) : (door.isOpen === false ? door.closed : door.open) * Math.PI / 180;
    const apply = (value: number) => {
      const angle = sliding ? door.closed * Math.PI / 180 : value;
      const offset = door.len * (.5 + (sliding ? value : 0));
      mesh.position.set(door.x + offset * Math.cos(angle), (door.z ?? 0) + height / 2,
        door.y + offset * Math.sin(angle));
      mesh.rotation.y = -angle;
    };
    mesh.userData.opening = {
      key: 'door:' + door.id + (sliding ? ':sliding' : ':hinged'), target, rotate: !sliding, apply,
    } satisfies OpeningMotion;
    apply(target);
    mesh.userData.selection = { kind: 'doors', index } satisfies Selection;
    plan.add(mesh);
  }
  for (const object of project.objects) {
    if (isFurnitureModel(object.model)) {
      addFurnitureModel(plan, object, object.model, (color, glass) => glass ? materials.glass(color) : materials.solid(color, object.covering));
      continue;
    }
    const cylindrical = object.shape === 'cylinder';
    const geometry = cylindrical ? new CylinderGeometry(.5, .5, object.h, 32)
      : new BoxGeometry(object.w, object.h, object.d);
    const mesh = new Mesh(geometry, materials.solid(object.color, object.covering));
    mesh.castShadow = mesh.receiveShadow = true;
    if (cylindrical) mesh.scale.set(object.w, 1, object.d);
    mesh.position.set(object.x, object.z + object.h / 2, object.y);
    mesh.rotation.y = -object.a * Math.PI / 180;
    mesh.name = object.name;
    mesh.userData.selection = object.id;
    plan.add(mesh);
  }
  return plan;
}

export function disposePlan(plan: Group) {
  const materials = new Set<MeshStandardMaterial>();
  plan.traverse(object => {
    if (object instanceof Mesh) {
      object.geometry.dispose();
      materials.add(object.material);
    }
  });
  const textures = new Set([...materials].flatMap(material => material.map ? [material.map] : []));
  for (const texture of textures) texture.dispose();
  for (const material of materials) material.dispose();
}
