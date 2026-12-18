import type { TransformHandle, TransformTarget } from './transforms';
import { doorPose } from './doorPose';
import type { Footprint, Project } from './schema';
import { sameSelection, type Selection } from './architecture';

export interface AlignmentGuide { x?: number; y?: number; z: number }
export interface Edges { minX: number; maxX: number; minY: number; maxY: number; z: number; top?: number }
const reach = .13;

function rectangle(item: Footprint, z: number, top?: number): Edges {
  return { minX: item.x, maxX: item.x + item.w, minY: item.y, maxY: item.y + item.d, z, top };
}

function rotated(item: Footprint, z: number, a: number, top?: number): Edges {
  const angle = a * Math.PI / 180;
  const cosine = Math.abs(Math.cos(angle));
  const sine = Math.abs(Math.sin(angle));
  const w = cosine * item.w + sine * item.d;
  const d = sine * item.w + cosine * item.d;
  return rectangle({ x: item.x - w / 2, y: item.y - d / 2, w, d }, z, top);
}

function selectionEdges(project: Project, selection: Exclude<Selection, null>): Edges | undefined {
  if (typeof selection === 'number') {
    const item = project.objects.find(object => object.id === selection);
    return item && !item.hidden ? rotated(item, item.z, item.a, item.z + item.h) : undefined;
  }
  const { kind, index } = selection;
  if (project[kind][index]?.hidden) return;
  if (kind === 'doors') {
    const door = project.doors[index];
    if (!door) return;
    const pose = doorPose(door, door.isOpen !== false);
    const distance = door.len * pose.sign / 2;
    return rotated({ x: pose.x + Math.cos(pose.angle) * distance,
      y: pose.y + Math.sin(pose.angle) * distance, w: door.len, d: .04 }, door.z ?? 0, pose.angle * 180 / Math.PI,
      (door.z ?? 0) + Math.min(project.view.wh, door.h ?? 2.15));
  }
  if (kind === 'windows') {
    const window = project.windows[index];
    if (!window) return;
    const host = project.walls.find(wall => wall.id === window.hostId);
    const z = window.sill + (host?.z ?? 0);
    const height = Math.max(0, Math.min(window.height, Math.min(project.view.wh, host?.h ?? Infinity) - window.sill));
    return rectangle(window, z, z + height);
  }
  const item = project[kind][index];
  const height = kind === 'walls' ? Math.min(project.view.wh, project.walls[index]?.h ?? 2.6) : 0;
  return item && rectangle(item, item.z, item.z + height);
}

export function snapResize(project: Project, selection: Selection, target: TransformTarget, handle: TransformHandle, amount: number) {
  if (selection === null || handle === 'rotate' || handle === 'elevate') return;
  const height = handle === 'height';
  const acrossWidth = handle === 'left' || handle === 'right';
  const sign = handle === 'left' || handle === 'back' ? -1 : 1;
  const angle = target.a * Math.PI / 180 + (acrossWidth ? 0 : Math.PI / 2);
  const dx = sign * Math.cos(angle);
  const dy = sign * Math.sin(angle);
  const halfSize = (acrossWidth ? target.w : target.d) / 2;
  const halfSide = (acrossWidth ? target.d : target.w) / 2;
  const x = target.x + dx * (halfSize + amount);
  const y = target.y + dy * (halfSize + amount);
  const minX = x - Math.abs(dy) * halfSide;
  const maxX = x + Math.abs(dy) * halfSide;
  const minY = y - Math.abs(dx) * halfSide;
  const maxY = y + Math.abs(dx) * halfSide;
  let correction: number | undefined;
  const check = (value: number) => {
    if (Math.abs(value) <= reach && (correction === undefined || Math.abs(value) < Math.abs(correction))) correction = value;
  };

  const footprint = height ? selectionEdges(project, selection) : undefined;
  const hostId = typeof selection === 'object' && (selection.kind === 'doors' || selection.kind === 'windows')
    ? project[selection.kind][selection.index]?.hostId : undefined;
  function match(edges: Edges) {
    if (height) {
      if (!footprint || footprint.minX > edges.maxX + reach || footprint.maxX < edges.minX - reach
        || footprint.minY > edges.maxY + reach || footprint.maxY < edges.minY - reach) return;
      if (edges.top !== undefined) check(edges.top - (target.z + target.h + amount));
      return;
    }
    if (Math.abs(target.z - edges.z) > .25) return;
    if (Math.abs(dx) >= .7 && minY <= edges.maxY + reach && maxY >= edges.minY - reach) {
      for (const edge of [edges.minX, edges.maxX]) check((edge - (dx > 0 ? maxX : minX)) / dx);
    }
    if (Math.abs(dy) >= .7 && minX <= edges.maxX + reach && maxX >= edges.minX - reach) {
      for (const edge of [edges.minY, edges.maxY]) check((edge - (dy > 0 ? maxY : minY)) / dy);
    }
  }

  for (const item of project.objects) {
    if (item.hidden) continue;
    if (item.id !== selection) match(rotated(item, item.z, item.a, item.z + item.h));
  }
  for (const kind of ['walls', 'floors', 'doors', 'windows'] as const) {
    project[kind].forEach((item, index) => {
      const candidate = { kind, index };
      if (sameSelection(selection, candidate) || (kind === 'walls' && project.walls[index].id === hostId)) return;
      if (typeof selection === 'object' && selection.kind === 'walls' && 'hostId' in item
        && item.hostId === project.walls[selection.index]?.id) return;
      const edges = selectionEdges(project, candidate);
      if (edges) match(edges);
    });
  }
  return correction === undefined ? undefined : amount + correction;
}

export function clingPlacement(project: Project, selected: Exclude<Selection, null>, delta: { x: number; y: number }, ignored: Selection[] = []) {
  const target = selectionEdges(project, selected);
  if (!target) return { delta, guide:undefined };
  const neighbors:Edges[]=[];
  for (const item of project.objects) {
    if (item.hidden) continue;
    if (item.id !== selected && !ignored.includes(item.id)) neighbors.push(rotated(item, item.z, item.a));
  }
  for (const kind of ['walls', 'floors', 'doors', 'windows'] as const) {
    project[kind].forEach((_, index) => {
      const candidate = { kind, index };
      if (sameSelection(selected, candidate) || ignored.some(item => sameSelection(item, candidate))) return;
      if ((kind === 'windows' || kind === 'doors') && [selected, ...ignored].some(item =>
        typeof item === 'object' && item?.kind === 'walls'
        && project[kind][index].hostId === project.walls[item.index]?.id)) return;
      const edges = selectionEdges(project, { kind, index });
      if (edges) neighbors.push(edges);
    });
  }
  return alignEdges(target,neighbors,delta);
}

export function alignEdges(target:Edges,neighbors:Edges[],delta:{x:number;y:number}){
  const elevation = target.z;
  const moved = { minX: target.minX + delta.x, maxX: target.maxX + delta.x,
    minY: target.minY + delta.y, maxY: target.maxY + delta.y };
  type Match = { correction: number; line: number };
  const axes: { x?: Match; y?: Match } = {};
  function match(edges: Edges) {
    if (Math.abs(elevation - edges.z) > .25) return;
    const find = (current: Match | undefined, from: number[], to: number[]) => {
      for (const source of from) {
        for (const line of to) {
          const correction = line - source;
          if (Math.abs(correction) <= reach && (!current || Math.abs(correction) < Math.abs(current.correction))) {
            current = { correction, line };
          }
        }
      }
      return current;
    };
    if (moved.minY <= edges.maxY + reach && moved.maxY >= edges.minY - reach) {
      axes.x = find(axes.x, [moved.minX, moved.maxX], [edges.minX, edges.maxX]);
    }
    if (moved.minX <= edges.maxX + reach && moved.maxX >= edges.minX - reach) {
      axes.y = find(axes.y, [moved.minY, moved.maxY], [edges.minY, edges.maxY]);
    }
  }

  for(const edges of neighbors)match(edges);
  const { x, y } = axes;
  const guide: AlignmentGuide | undefined = x || y ? { x: x?.line, y: y?.line, z: target.z + .035 } : undefined;
  return { delta: { x: delta.x + (x?.correction ?? 0), y: delta.y + (y?.correction ?? 0) }, guide };
}
