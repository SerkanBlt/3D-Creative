import type { Footprint, Project, Wall, WindowOpening } from './schema';
import { doorMaterials, floorMaterials, isMaterialColor } from './materials';

export const architectureKinds = ['walls', 'floors', 'doors', 'windows'] as const;
export type ArchitectureKind = typeof architectureKinds[number];
export interface ArchitectureSelection {
  kind: ArchitectureKind;
  index: number;
}
export type Selection = number | ArchitectureSelection | null;

export const architectureNames: Record<ArchitectureKind, string> = {
  walls: 'Duvar', floors: 'Zemin', doors: 'Kapı', windows: 'Pencere',
};

export function sameSelection(first: Selection, second: Selection) {
  if (first === second) return true;
  return typeof first === 'object' && first !== null && typeof second === 'object' && second !== null
    && first.kind === second.kind && first.index === second.index;
}

export function wallOpeningArea(host: Wall, width: number, offset: number): Footprint {
  const vertical = host.d > host.w;
  return vertical ? { x: host.x, y: host.y + offset, w: host.w, d: width }
    : { x: host.x + offset, y: host.y, w: width, d: host.d };
}

function attachedWindow(window: WindowOpening, wall: Wall) {
  const length = Math.max(wall.w, wall.d);
  const width = Math.min(length, Math.max(.1, window.width ?? 1));
  const offset = Math.min(length - width, Math.max(0, window.offset ?? 0));
  return { ...window, ...wallOpeningArea(wall, width, offset), width, offset };
}

export function architectureTitle(project: Project, selection: ArchitectureSelection) {
  const { kind, index } = selection;
  const item = project[kind][index];
  return item && 'name' in item ? item.name : architectureNames[kind] + ' ' + (index + 1);
}

export function architectureFields(project: Project, selection: ArchitectureSelection) {
  const { kind, index } = selection;
  const item = project[kind][index];
  if (!item) return {};
  const { x, y } = item;
  switch (kind) {
    case 'floors': {
      const { w, d, z } = project.floors[index];
      return { x, y, z, w, d };
    }
    case 'walls': {
      const { w, d, z, h } = project.walls[index];
      return { x, y, z, w, d, h: h ?? (Math.min(w, d) < .09 ? .85 : 2.6) };
    }
    case 'doors': {
      const { len, closed, open, isOpen, z, h } = project.doors[index];
      return { x, y, z: z ?? 0, h: h ?? 2.15, len, closed, open, isOpen: isOpen === false ? 0 : 1 };
    }
    case 'windows': {
      const { sill, height, w, d, hostId, width, offset, isOpen } = project.windows[index];
      const windowOpen = isOpen === true ? 1 : 0;
      return project.walls.some(wall => wall.id === hostId)
        ? { width: width ?? Math.max(w, d), offset: offset ?? 0, sill, height, windowOpen }
        : { x, y, w, d, sill, height, windowOpen };
    }
  }
}

function replace<T>(items: T[], index: number, value: T) {
  return items.map((item, current) => current === index ? value : item);
}

export function editArchitecture(
  project: Project, selection: ArchitectureSelection, values: Record<string, number>, snap: boolean, material?: string,
): Project {
  const { kind, index } = selection;
  if (!project[kind][index]) return project;
  const measure = (key: string, min = -Infinity, max = Infinity) => {
    const value = values[key];
    if (!Number.isFinite(value) || value < min || value > max) {
      throw new Error('Ölçüler geçerli aralıkta olmalı.');
    }
    return value;
  };
  const position = (key: string, min = -Infinity, max = Infinity) => {
    const value = measure(key, min, max);
    return snap ? Math.min(max, Math.max(min, Math.round(value * 20) / 20)) : value;
  };
  const footprint = (minimum: number, maximum: number) => ({
    x: position('x'), y: position('y'), w: measure('w', minimum, maximum), d: measure('d', minimum, maximum),
  });

  switch (kind) {
    case 'floors': {
      const current = project.floors[index];
      if (material !== undefined && material !== current.surface && !Object.hasOwn(floorMaterials, material)) {
        throw new Error('Geçerli bir zemin yüzeyi seçin.');
      }
      const floor = { ...current, ...footprint(.1, 50), z: position('z', -10, 10),
        surface: material ?? current.surface };
      return { ...project, floors: replace(project.floors, index, floor) };
    }
    case 'walls': {
      const current = project.walls[index];
      if (material !== undefined && !isMaterialColor(material)) throw new Error('Geçerli bir renk seçin.');
      const wall = { ...current, ...footprint(.05, Infinity),
        z: position('z'), h: measure('h', .05, 2.6), color: material ?? current.color };
      const windows = project.windows.map(window =>
        window.hostId === wall.id ? attachedWindow(window, wall) : window);
      return { ...project, walls: replace(project.walls, index, wall), windows };
    }
    case 'doors': {
      const current = project.doors[index];
      if (material !== undefined && material !== current.finish && !Object.hasOwn(doorMaterials, material)) {
        throw new Error('Geçerli bir kapı yüzeyi seçin.');
      }
      const door = { ...current, x: position('x'), y: position('y'), finish: material ?? current.finish,
        z: values.z === undefined ? current.z : position('z', -10, 10),
        h: values.h === undefined ? current.h : measure('h', .05, 2.6),
        len: measure('len', Number.MIN_VALUE), closed: measure('closed'), open: measure('open'),
        isOpen: measure('isOpen', 0, 1) === 1 };
      return { ...project, doors: replace(project.doors, index, door) };
    }
    case 'windows': {
      const current = project.windows[index];
      const sill = measure('sill', 0, 2.5);
      const height = measure('height', .1, 2.6 - sill + Number.EPSILON * 4);
      const isOpen = values.windowOpen === undefined ? current.isOpen : measure('windowOpen', 0, 1) === 1;
      const host = project.walls.find(wall => wall.id === current.hostId);
      const length = host ? Math.max(host.w, host.d) : 0;
      let window: WindowOpening;
      if (host) {
        const width = measure('width', Math.min(.1, length), length);
        const offset = position('offset', 0, length - width);
        window = attachedWindow({ ...current, width, offset, sill, height, isOpen }, host);
      } else {
        window = { ...current, ...footprint(Number.MIN_VALUE, Infinity), sill, height, isOpen };
      }
      return { ...project, windows: replace(project.windows, index, window) };
    }
  }
}

export function addArchitecture(project: Project, kind: ArchitectureKind, selected: Selection): Project {
  if (project[kind].length >= 500) return project;
  const floor = project.floors[0];
  const x = floor?.x ?? 0;
  const y = floor?.y ?? 0;
  switch (kind) {
    case 'floors':
      return { ...project, floors: [...project.floors, { x, y, z: 0, w: 4, d: 3, surface: 'wood' }] };
    case 'walls': {
      const ids = new Set(project.walls.map(wall => wall.id));
      let id = -1;
      while (ids.has(id)) id -= 1;
      return { ...project, walls: [...project.walls, { id, x, y, z: 0, w: 4, d: .15, h: 2.6 }] };
    }
    case 'doors': {
      const ids = new Set(project.doors.map(door => door.id));
      let suffix = 1;
      while (ids.has('door-new-' + suffix)) suffix += 1;
      return { ...project, doors: [...project.doors, {
        id: 'door-new-' + suffix, name: 'Kapı ' + suffix, x, y, len: .9, closed: 0, open: 90, isOpen: false, motion: 'sliding',
      }] };
    }
    case 'windows': {
      const ids = new Set(project.windows.map(window => window.id));
      let suffix = 1;
      while (ids.has('win-new-' + suffix)) suffix += 1;
      const host = typeof selected === 'object' && selected?.kind === 'walls' ? project.walls[selected.index] : undefined;
      const opening = { id: 'win-new-' + suffix, name: 'Pencere ' + suffix,
        x, y, w: 1, d: .15, sill: .65, height: 1.1 };
      const window = host ? attachedWindow({ ...opening, hostId: host.id, width: 1, offset: 0 }, host) : opening;
      return { ...project, windows: [...project.windows, window] };
    }
  }
}

export function removeArchitecture(project: Project, { kind, index }: ArchitectureSelection): Project {
  if (!project[kind][index]) return project;
  const remove = <T>(items: T[]) => items.filter((_, current) => current !== index);
  switch (kind) {
    case 'floors': return { ...project, floors: remove(project.floors) };
    case 'doors': return { ...project, doors: remove(project.doors) };
    case 'windows': return { ...project, windows: remove(project.windows) };
    case 'walls': {
      const wall = project.walls[index];
      const windows = project.windows.map(window => {
        if (window.hostId !== wall.id) return window;
        const { hostId, offset, width, ...detached } = window;
        return detached;
      });
      return { ...project, walls: remove(project.walls), windows };
    }
  }
}
