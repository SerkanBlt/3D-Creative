import {replaceParts} from './replaceParts';
import {addAsset} from './assetGeometry';
import {
  BoxGeometry, CylinderGeometry, ExtrudeGeometry, Group, Mesh, Shape, type MeshStandardNodeMaterial,
} from 'three/webgpu';
import type { Floor, Footprint, Project } from '../project/schema';
import { isFurnitureModel } from '../project/furnitureCatalog';
import { addFurnitureModel } from './furnitureModels';
import type { Selection } from '../project/architecture';
import { doorMaterials, materialColor } from '../project/materials';
import { applySurfaceUV, createPlanMaterials } from './surfaces';
import type { OpeningMotion } from './openingAnimation';
import { partition, windowLayout, windowPanes } from '../project/windowLayout';
import { doorPose } from '../project/doorPose';

export function center(area: Footprint) {
  return [area.x + area.w / 2, area.y + area.d / 2] as const;
}

function floorGeometry(floor: Floor) {
  const { w, d, shape } = floor;
  const outline = new Shape();
  if (shape === 'ellipse') {
    outline.absellipse(w / 2, d / 2, w / 2, d / 2, 0, Math.PI * 2, false, 0);
  } else if (shape === 'semicircle') {
    outline.absellipse(w / 2, 0, w / 2, d, 0, Math.PI, false, 0);
    outline.closePath();
  } else {
    outline.moveTo(0, 0);
    outline.lineTo(w, 0);
    outline.lineTo(w, d / 2);
    outline.lineTo(w / 2, d / 2);
    outline.lineTo(w / 2, d);
    outline.lineTo(0, d);
    outline.closePath();
  }
  return new ExtrudeGeometry(outline, { depth: .04, bevelEnabled: false, curveSegments: 32 }).rotateX(Math.PI / 2);
}

export function createPlan(project: Project) {
  const plan = new Group();
  const materials = createPlanMaterials();
  function box(area: Footprint, bottom: number, height: number, material: MeshStandardNodeMaterial, selection: Selection) {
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
    if (floor.hidden) continue;
    const material = materials.floor(floor.surface, floor.color, floor.surfaceVariant);
    const selection = { kind: 'floors', index } as const;
    if (!floor.shape || floor.shape === 'rectangle') {
      const mesh = box(floor, floor.z - .04, .04, material, selection);
      if (mesh) mesh.castShadow = false;
    } else {
      const mesh = new Mesh(floorGeometry(floor), material);
      mesh.position.set(floor.x, floor.z, floor.y);
      mesh.receiveShadow = true;
      mesh.userData.selection = selection;
      plan.add(mesh);
    }
  }
  for (const [wallIndex, wall] of project.walls.entries()) {
    if (wall.hidden) continue;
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
    const active = windowPanes(window);
    for (const [column, bay] of bays.entries()) {
      for (const [row, level] of levels.entries()) {
        const pane = active.find(item => item.row === row && item.column === column);
        const sashParts: Mesh[] = [];
        const rowBottom = window.height - level.start - level.size;
        const h = Math.min(level.size, height - rowBottom);
        if (h <= 0) continue;
        const sill = bottom + rowBottom;
        const trim = Math.min(.038, bay.size * .22, h * .2);
        const track = pane && !hinged ? -.022 : 0;
        const piece = (from: number, width: number, z: number, partHeight: number, surface: MeshStandardNodeMaterial) => {
          const start = bay.start + from;
          const area = vertical ? { ...glass, x: glass.x + track, y: glass.y + start, d: width }
            : { ...glass, x: glass.x + start, y: glass.y + track, w: width };
          const mesh = box(area, z, partHeight, surface, selection);
          if (mesh) {
            mesh.userData.windowPane = row * columns.length + column;
            if(surface.transparent){
              const {x,y,z}=mesh.position;
              mesh.userData.portal=[x,y,z,width*partHeight,vertical?0:width,0,vertical?width:0,0,0,partHeight,0,0];
            }
            if (pane) sashParts.push(mesh);
          }
        };
        piece(trim, bay.size - 2 * trim, sill + trim, h - 2 * trim, material);
        piece(0, bay.size, sill, trim, frame);
        piece(0, bay.size, sill + h - trim, trim, frame);
        piece(0, trim, sill + trim, h - 2 * trim, frame);
        piece(bay.size - trim, trim, sill + trim, h - 2 * trim, frame);
        if (!pane || !sashParts[0]) continue;
        const right = pane.side === 'right';
        const pivot = bay.start + (right ? bay.size : 0);
        const pivotX = vertical ? x : glass.x + pivot;
        const pivotZ = vertical ? glass.y + pivot : y;
        const starts = sashParts.map(part => part.position.clone());
        const target = Number(pane.open === true);
        const apply = (value: number) => {
          const angle = hinged ? value * Math.PI * (vertical ? -.46 : .46) * (right ? -1 : 1) : 0;
          const cosine = Math.cos(angle);
          const sine = Math.sin(angle);
          const slide = hinged ? 0 : bay.size * value * (right ? 1 : -1);
          sashParts.forEach((part, i) => {
            const dx = starts[i].x - pivotX;
            const dz = starts[i].z - pivotZ;
            part.position.x = pivotX + dx * cosine - dz * sine + (vertical ? 0 : slide);
            part.position.z = pivotZ + dx * sine + dz * cosine + (vertical ? slide : 0);
            part.rotation.y = -angle;
          });
        };
        sashParts[0].userData.opening = {
          key: ['window', window.id, row, column, window.motion, pane.side].join(':'), target, apply, duration: 1050,
        } satisfies OpeningMotion;
        apply(target);
      }
    }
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
    const target = Number(door.isOpen !== false);
    const selection = { kind: 'doors', index } as const;
    const hardware = materials.solid('#595b5f', 'metal');
    const handleLength = Math.min(door.len * .27, .115);
    const handleRoom = Math.min(door.len * .14, .09);
    const handleHeight = Math.min(height * .52, 1.04);
    const handles = [-1, 1].map(side => {
      const handle = new Mesh(new BoxGeometry(handleLength, .028, .045), hardware);
      handle.userData.selection = selection;
      handle.castShadow = true;
      plan.add(handle);
      return { handle, side };
    });
    const place = (part: Mesh, distance: number, altitude: number, depth: number, pose: ReturnType<typeof doorPose>) => {
      const cosine = Math.cos(pose.angle);
      const sine = Math.sin(pose.angle);
      const offset = distance * pose.sign;
      part.position.set(pose.x + offset * cosine - depth * sine, (door.z ?? 0) + altitude,
        pose.y + offset * sine + depth * cosine);
      part.rotation.y = -pose.angle;
    };
    const apply = (value: number) => {
      const pose = doorPose(door, target === 1, value);
      place(mesh, door.len / 2, height / 2, 0, pose);
      const handleAt = sliding && door.openingSide !== 'left' ? handleRoom + handleLength / 2
        : door.len - handleRoom - handleLength / 2;
      for (const { handle, side } of handles) place(handle, handleAt, handleHeight, side * .039, pose);
    };
    if (!sliding) {
      const closed = doorPose(door, false);
      for (const scale of [.22, .78]) {
        const hinge = new Mesh(new CylinderGeometry(.018, .018, Math.min(.095, height / 4), 10), hardware);
        hinge.userData.selection = selection;
        place(hinge, 0, height * scale, door.openingDirection === 'out' ? -.027 : .027, closed);
        plan.add(hinge);
      }
    }
    mesh.userData.opening = { key: ['door', door.id, door.motion, door.openingSide, door.openingDirection].join(':'), target, apply, duration: 1150 } satisfies OpeningMotion;
    apply(target);
    mesh.userData.selection = selection;
    plan.add(mesh);
  }
  for (const object of project.objects) {
    if (object.hidden) continue;
    const start=plan.children.length;
    if (object.asset) { addAsset(plan,object,object.asset); replaceParts(plan,start,object); continue; }
    if (object.library) {
      // Mark the place of a model that is not downloaded yet.
      const mesh = new Mesh(new BoxGeometry(object.w, object.h, object.d), materials.glass('#9cddad'));
      mesh.position.set(object.x, object.z + object.h / 2, object.y);
      mesh.rotation.y = -object.a * Math.PI / 180;
      mesh.name = object.name;
      mesh.userData.selection = object.id;
      plan.add(mesh);
      continue;
    }
    if (isFurnitureModel(object.model)) {
      addFurnitureModel(plan, object, object.model, (color, glass) => glass ? materials.glass(color) : materials.solid(color, object.covering));
      replaceParts(plan,start,object);
      continue;
    }
    const cylindrical = object.shape === 'cylinder';
    const geometry = cylindrical ? new CylinderGeometry(.5, .5, object.h, 128)
      : new BoxGeometry(object.w, object.h, object.d);
    const mesh = new Mesh(geometry, materials.solid(object.color, object.covering));
    mesh.castShadow = mesh.receiveShadow = true;
    if (cylindrical) mesh.scale.set(object.w, 1, object.d);
    mesh.position.set(object.x, object.z + object.h / 2, object.y);
    mesh.rotation.y = -object.a * Math.PI / 180;
    mesh.name = object.name;
    mesh.userData.selection = object.id;
    plan.add(mesh);
    replaceParts(plan,start,object);
  }
  return plan;
}

export function disposePlan(plan: Group) {
  const materials = new Set<MeshStandardNodeMaterial>();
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
