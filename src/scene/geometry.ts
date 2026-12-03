import {
  BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial,
  type BufferGeometry,
} from 'three';
import type { Footprint, Project } from '../project/schema';
import type { Selection } from '../project/architecture';

export function center(area: Footprint) {
  return [area.x + area.w / 2, area.y + area.d / 2] as const;
}

function solid(geometry: BufferGeometry, color: string, opacity = 1) {
  return new Mesh(geometry, new MeshStandardMaterial({
    color, opacity, transparent: opacity < 1, depthWrite: opacity === 1,
  }));
}

export function createPlan(project: Project) {
  const plan = new Group();
  function box(area: Footprint, bottom: number, height: number, color: string, selection: Selection, opacity = 1) {
    if (height <= 0) return;
    const mesh = solid(new BoxGeometry(area.w, height, area.d), color, opacity);
    const [x, y] = center(area);
    mesh.position.set(x, bottom + height / 2, y);
    mesh.userData.selection = selection;
    plan.add(mesh);
  }

  const surfaces: Record<string, string> = {
    wood: '#bc986d', tile: '#aebbbd', carpet: '#8f9d91', stone: '#c1b7a6',
  };
  for (const [index, floor] of project.floors.entries()) {
    box(floor, floor.z - .04, .04, surfaces[floor.surface ?? 'wood'] ?? surfaces.wood, { kind: 'floors', index });
  }
  for (const [wallIndex, wall] of project.walls.entries()) {
    const selection = { kind: 'walls', index: wallIndex } as const;
    const height = Math.min(project.view.wh, wall.h ?? 2.6);
    const windows = project.windows.filter(window => window.hostId === wall.id && !window.hidden);
    const vertical = wall.d > wall.w;
    const length = vertical ? wall.d : wall.w;
    const spans = windows.map(window => {
      const start = vertical ? window.y - wall.y : window.x - wall.x;
      return { start, end: start + (vertical ? window.d : window.w), window };
    });
    const boundaries = [...new Set([0, length, ...spans.flatMap(span => [span.start, span.end])]
      .map(boundary => Math.min(length, Math.max(0, boundary))))].sort((a, b) => a - b);
    for (let index = 1; index < boundaries.length; index += 1) {
      const start = boundaries[index - 1];
      const end = boundaries[index];
      const midpoint = (start + end) / 2;
      const cuts = spans.filter(span => midpoint >= span.start && midpoint < span.end)
        .map(({ window }) => ({ lower: window.sill, upper: window.sill + window.height }))
        .sort((a, b) => a.lower - b.lower);
      const area = vertical ? { ...wall, y: wall.y + start, d: end - start }
        : { ...wall, x: wall.x + start, w: end - start };
      let bottom = 0;
      for (const cut of cuts) {
        box(area, wall.z + bottom, Math.min(height, cut.lower) - bottom, wall.color ?? '#f6f3eb', selection);
        bottom = Math.max(bottom, cut.upper);
      }
      box(area, wall.z + bottom, height - bottom, wall.color ?? '#f6f3eb', selection);
    }
  }
  for (const [index, window] of project.windows.entries()) {
    if (window.hidden) continue;
    const [x, y] = center(window);
    const host = project.walls.find(wall => wall.id === window.hostId);
    const vertical = host ? host.d > host.w : window.d > window.w;
    const glass = vertical ? { ...window, x: x - .015, w: .03 }
      : { ...window, y: y - .015, d: .03 };
    const height = Math.min(window.height, project.view.wh - window.sill);
    box(glass, (host?.z ?? 0) + window.sill, height, '#78b7cb', { kind: 'windows', index }, .5);
  }
  const finishes: Record<string, string> = {
    oak: '#b88b5e', walnut: '#785039', white: '#f2f0e9', gray: '#92999f', glass: '#a8ceda',
  };
  for (const [index, door] of project.doors.entries()) {
    const height = Math.min(project.view.wh, 2.15);
    if (door.hidden || height <= 0) continue;
    const finish = door.finish ?? (door.glass ? 'glass' : 'oak');
    const mesh = solid(new BoxGeometry(door.len, height, .04),
      finishes[finish] ?? finishes.oak, finish === 'glass' ? .6 : 1);
    const angle = (door.isOpen === false ? door.closed : door.open) * Math.PI / 180;
    mesh.position.set(door.x + door.len / 2 * Math.cos(angle), height / 2,
      door.y + door.len / 2 * Math.sin(angle));
    mesh.rotation.y = -angle;
    mesh.userData.selection = { kind: 'doors', index } satisfies Selection;
    plan.add(mesh);
  }
  for (const object of project.objects) {
    const cylindrical = object.shape === 'cylinder';
    const geometry = cylindrical ? new CylinderGeometry(.5, .5, object.h, 32)
      : new BoxGeometry(object.w, object.h, object.d);
    const mesh = solid(geometry, object.color);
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
  plan.traverse(object => {
    if (object instanceof Mesh) {
      object.geometry.dispose();
      (object.material as MeshStandardMaterial).dispose();
    }
  });
}
