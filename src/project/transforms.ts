import { minSize, toStep, type Snap } from './precision';
import { doorPose } from './doorPose';
import { architectureFields, editArchitecture, type Selection } from './architecture';
import { editFurniture } from './editor';
import type { Project } from './schema';

export type TransformHandle = 'left' | 'right' | 'front' | 'back' | 'rotate' | 'elevate' | 'height';

export interface TransformTarget {
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  h: number;
  a: number;
  orthogonal: boolean;
  handles: TransformHandle[];
}

const rectangle: TransformHandle[] = ['left', 'right', 'front', 'back', 'rotate', 'elevate'];
const radians = (degrees: number) => degrees * Math.PI / 180;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function transformTarget(project: Project, selection: Selection): TransformTarget | undefined {
  if (selection === null) return;
  if (typeof selection === 'number') {
    const item = project.objects.find(object => object.id === selection);
    return item && { ...item, orthogonal: false, handles: [...rectangle, 'height'] };
  }

  const { kind, index } = selection;
  const item = project[kind][index];
  if (!item) return;
  if (kind === 'doors') {
    const door = project.doors[index];
    const pose = doorPose(door, door.isOpen !== false);
    const a = pose.angle * 180 / Math.PI + (pose.sign < 0 ? 180 : 0);
    const distance = door.len * pose.sign / 2;
    return { x: pose.x + Math.cos(pose.angle) * distance,
      y: pose.y + Math.sin(pose.angle) * distance, z: door.z ?? 0,
      w: door.len, d: .04, h: Math.min(project.view.wh, door.h ?? 2.15), a,
      orthogonal: false, handles: project.walls.some(wall => wall.id === door.hostId)
        ? ['right', 'elevate', 'height'] : ['right', 'rotate', 'elevate', 'height'] };
  }
  if (kind === 'windows') {
    const window = project.windows[index];
    const host = project.walls.find(wall => wall.id === window.hostId);
    const vertical = !!host && host.d > host.w;
    return { x: window.x + window.w / 2, y: window.y + window.d / 2, z: (host?.z ?? 0) + window.sill,
      w: vertical ? window.d : window.w, d: vertical ? window.w : window.d,
      h: Math.max(0, Math.min(window.height, Math.min(project.view.wh, host?.h ?? Infinity) - window.sill)),
      a: vertical ? 90 : 0, orthogonal: true,
      handles: host ? ['left', 'right', 'elevate', 'height'] : [...rectangle, 'height'] };
  }
  const surface = kind === 'floors' ? project.floors[index] : project.walls[index];
  return { x: surface.x + surface.w / 2, y: surface.y + surface.d / 2, z: surface.z,
    w: surface.w, d: surface.d, h: kind === 'floors' ? 0 : Math.min(project.view.wh, project.walls[index].h ?? 2.6),
    a: 0, orthogonal: true, handles: kind === 'floors' ? rectangle : [...rectangle, 'height'] };
}

export function transformSelection(
  project: Project, selection: Selection, handle: TransformHandle, amount: number, snap: Snap,
): Project {
  const target = transformTarget(project, selection);
  if (selection === null || !target?.handles.includes(handle) || !Number.isFinite(amount) || !amount) return project;
  const step = (value: number) => toStep(value, snap);
  const stored = snap === 'fine' ? snap : false;
  const smallest = snap === 'fine' ? minSize : .05;
  const rotation = target.orthogonal ? Math.round(amount / 90) * 90 : snap === true ? Math.round(amount / 15) * 15 : amount;
  const horizontal = handle === 'left' || handle === 'right';
  const sign = handle === 'left' || handle === 'back' ? -1 : 1;

  if (typeof selection === 'number') {
    const item = project.objects.find(object => object.id === selection)!;
    if (handle === 'rotate') return rotation ? editFurniture(project, selection, { ...item, a: item.a + rotation }, stored) : project;
    if (handle === 'elevate') return editFurniture(project, selection, { ...item, z: clamp(step(item.z + amount), -10, 10) }, stored);
    if (handle === 'height') return editFurniture(project, selection, { ...item, h: clamp(step(item.h + amount), Math.min(smallest, item.h), 10) }, stored);
    const dimension = horizontal ? 'w' : 'd';
    const size = clamp(step(item[dimension] + amount), Math.min(smallest, item[dimension]), 10);
    const shift = sign * (size - item[dimension]) / 2;
    const a = radians(item.a) + (horizontal ? 0 : Math.PI / 2);
    return editFurniture(project, selection, {
      ...item, [dimension]: size, x: item.x + Math.cos(a) * shift, y: item.y + Math.sin(a) * shift,
    }, stored);
  }

  const { kind, index } = selection;
  const values: Record<string, number> = {};
  for (const [key, value] of Object.entries(architectureFields(project, selection))) {
    if (typeof value === 'number') values[key] = value;
  }
  const apply = (next: Project = project) => editArchitecture(next, selection, values, stored);

  if (handle === 'elevate') {
    const key = kind === 'windows' ? 'sill' : 'z';
    const next = clamp(step(values[key] + amount), kind === 'windows' ? 0 : -10,
      kind === 'windows' ? 2.6 - values.height : 10);
    if (next === values[key]) return project;
    values[key] = next;
    return apply();
  }
  if (handle === 'height') {
    const key = kind === 'windows' ? 'height' : 'h';
    const next = clamp(step(values[key] + amount), kind === 'windows' ? .1 : .05,
      kind === 'windows' ? 2.6 - values.sill : 2.6);
    if (next === values[key]) return project;
    values[key] = next;
    return apply();
  }
  if (kind === 'doors') {
    if (handle === 'rotate') {
      if (!rotation) return project;
      values.open += rotation;
      values.closed += rotation;
    } else {
      const host = project.walls.find(wall => wall.id === project.doors[index].hostId);
      const max = host ? Math.max(host.w, host.d) - (values.offset ?? 0) : 50;
      values.len = clamp(step(values.len + amount), Math.min(.05, max), max);
    }
    return apply();
  }

  if (kind === 'windows' && values.offset !== undefined) {
    const host = project.walls.find(wall => wall.id === project.windows[index].hostId)!;
    const length = Math.max(host.w, host.d);
    const limit = sign < 0 ? values.offset + values.width : length - values.offset;
    const width = clamp(step(values.width + amount), Math.min(.1, limit), limit);
    if (width === values.width) return project;
    if (sign < 0) values.offset = clamp(values.offset + values.width - width, 0, length - width);
    values.width = width;
    return apply();
  }

  if (handle === 'rotate') {
    const turns = ((rotation / 90) % 4 + 4) % 4;
    if (!turns) return project;
    const vertical = values.d > values.w;
    if (turns % 2) [values.w, values.d] = [values.d, values.w];
    values.x = target.x - values.w / 2;
    values.y = target.y - values.d / 2;
    if (kind !== 'walls' || (vertical ? turns === 3 : turns === 1)) return apply();
    const wall = project.walls[index];
    const windows = project.windows.map(window => {
      if (window.hostId !== wall.id) return window;
      const width = window.width ?? (vertical ? window.d : window.w);
      const offset = window.offset ?? (vertical ? window.y - wall.y : window.x - wall.x);
      return { ...window, width, offset: Math.max(0, Math.max(wall.w, wall.d) - width - offset) };
    });
    const doors = project.doors.map(door => door.hostId === wall.id ? {
      ...door, offset: Math.max(0, Math.max(wall.w, wall.d) - door.len - (door.offset ?? 0)),
    } : door);
    return apply({ ...project, windows, doors });
  }

  const dimension = horizontal ? 'w' : 'd';
  const axis = horizontal ? 'x' : 'y';
  const size = clamp(step(values[dimension] + amount), kind === 'floors' ? .1 : .05, kind === 'floors' ? 50 : Infinity);
  if (size === values[dimension]) return project;
  if (sign < 0) values[axis] += values[dimension] - size;
  values[dimension] = size;
  return apply();
}
