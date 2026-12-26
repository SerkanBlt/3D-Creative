import { isUnchanged, roundStored, toStep, type Snap } from './precision';
import type { Door, Footprint, Project, Wall, WindowOpening } from './schema';
import { doorMaterials, floorMaterials, isMaterialColor, readFloorVariant } from './materials';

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

export function attachedDoor(door: Door, wall: Wall): Door {
  const vertical = wall.d > wall.w;
  const length = Math.max(wall.w, wall.d);
  const len = Math.min(length, door.len);
  const offset = Math.min(length - len, Math.max(0, door.offset ?? 0));
  const closed = vertical ? 90 : 0;
  return { ...door, hostId: wall.id, offset, len,
    x: wall.x + (vertical ? wall.w / 2 : offset), y: wall.y + (vertical ? offset : wall.d / 2),
    closed, open: closed + (door.open - door.closed) };
}

function openingSpace(project: Project, wall: Wall, preferred: number) {
  const spans = [
    ...project.doors.filter(door => door.hostId === wall.id).map(door => ({ start: door.offset ?? 0, width: door.len })),
    ...project.windows.filter(window => window.hostId === wall.id).map(window => ({
      start: window.offset ?? 0, width: window.width ?? Math.max(window.w, window.d),
    })),
  ].sort((first, second) => first.start - second.start);
  const length = Math.max(wall.w, wall.d);
  let cursor = 0;
  let best = { offset: 0, width: 0 };
  for (const span of [...spans, { start: length, width: 0 }]) {
    const gap = span.start - cursor;
    if (gap >= preferred) return { offset: cursor, width: preferred };
    if (gap > best.width) best = { offset: cursor, width: gap };
    cursor = Math.max(cursor, span.start + span.width);
  }
  return best.width >= .1 ? best : undefined;
}

export function architectureTitle(project: Project, selection: ArchitectureSelection) {
  const { kind, index } = selection;
  const item = project[kind][index];
  return item?.name?.trim() || architectureNames[kind] + ' ' + (index + 1);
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
      const { len, closed, open, isOpen, z, h, hostId, offset } = project.doors[index];
      const fields = { z: z ?? 0, h: h ?? 2.15, len, isOpen: isOpen === false ? 0 : 1 };
      return project.walls.some(wall => wall.id === hostId)
        ? { ...fields, offset: offset ?? 0, open: open - closed }
        : { ...fields, x, y, closed, open };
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
  project: Project, selection: ArchitectureSelection, values: Record<string, number>, snap: Snap, material?: string,
): Project {
  const { kind, index } = selection;
  if (!project[kind][index]) return project;
  const original:Record<string,unknown>=architectureFields(project,selection);
  const kept = (key: string, min: number, max: number) => {
    const previous=original[key];
    return typeof previous==='number' && previous>=min && previous<=max && isUnchanged(values[key],previous) ? previous : undefined;
  };
  const measure = (key: string, min = -Infinity, max = Infinity) => {
    const value = values[key], previous = kept(key, min, max);
    if (previous !== undefined) return previous;
    if (!Number.isFinite(value) || value < min || value > max) {
      throw new Error('Ölçüler geçerli aralıkta olmalı.');
    }
    return Math.min(max, Math.max(min, roundStored(value, snap)));
  };
  const position = (key: string, min = -Infinity, max = Infinity) => {
    const value = measure(key, min, max);
    return snap === true && kept(key, min, max) === undefined ? Math.min(max, Math.max(min, toStep(value, snap))) : value;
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
        surface: material ?? current.surface, surfaceVariant: readFloorVariant(material ?? current.surface, current.surfaceVariant) };
      return { ...project, floors: replace(project.floors, index, floor) };
    }
    case 'walls': {
      const current = project.walls[index];
      if (material !== undefined && !isMaterialColor(material)) throw new Error('Geçerli bir renk seçin.');
      const wall = { ...current, ...footprint(.05, Infinity),
        z: position('z'), h: measure('h', .05, 2.6), color: material ?? current.color };
      const windows = project.windows.map(window =>
        window.hostId === wall.id ? attachedWindow(window, wall) : window);
      const doors = project.doors.map(door => door.hostId === wall.id
        ? attachedDoor({ ...door, z: (door.z ?? 0) + wall.z - current.z }, wall) : door);
      return { ...project, walls: replace(project.walls, index, wall), windows, doors };
    }
    case 'doors': {
      const current = project.doors[index];
      if (material !== undefined && material !== current.finish && !Object.hasOwn(doorMaterials, material)) {
        throw new Error('Geçerli bir kapı yüzeyi seçin.');
      }
      const host = project.walls.find(wall => wall.id === current.hostId);
      const length = host ? Math.max(host.w, host.d) : Infinity;
      const len = measure('len', Number.MIN_VALUE, length);
      const next = { ...current, finish: material ?? current.finish,
        z: values.z === undefined ? current.z : position('z', -10, 10),
        h: values.h === undefined ? current.h : measure('h', .05, 2.6),
        len, isOpen: measure('isOpen', 0, 1) === 1 };
      const door = host ? attachedDoor({ ...next, closed: 0, open: measure('open'),
        offset: position('offset', 0, roundStored(length - len, 'fine')) }, host)
        : { ...next, x: position('x'), y: position('y'), closed: measure('closed'), open: measure('open') };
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
        const offset = position('offset', 0, roundStored(length - width, 'fine'));
        window = attachedWindow({ ...current, width, offset, sill, height, isOpen }, host);
      } else {
        window = { ...current, ...footprint(Number.MIN_VALUE, Infinity), sill, height, isOpen };
      }
      if (Array.isArray(current.panes) && isOpen !== current.isOpen) {
        window.panes = current.panes.map(pane => ({ ...pane, open: isOpen === true }));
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
  const host = typeof selected === 'object' && selected?.kind === 'walls' ? project.walls[selected.index] : undefined;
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
      const door: Door = { id: 'door-new-' + suffix, name: 'Kapı ' + suffix,
        x, y, len: .9, closed: 0, open: 90, isOpen: false, motion: 'sliding' };
      if (!host) return { ...project, doors: [...project.doors, door] };
      const space = openingSpace(project, host, door.len);
      return space ? { ...project, doors: [...project.doors, attachedDoor({
        ...door, len: space.width, offset: space.offset, z: host.z,
      }, host)] } : project;
    }
    case 'windows': {
      const ids = new Set(project.windows.map(window => window.id));
      let suffix = 1;
      while (ids.has('win-new-' + suffix)) suffix += 1;
      const opening = { id: 'win-new-' + suffix, name: 'Pencere ' + suffix,
        x, y, w: 1, d: .15, sill: .65, height: 1.1 };
      if (!host) return { ...project, windows: [...project.windows, opening] };
      const space = openingSpace(project, host, 1);
      return space ? { ...project, windows: [...project.windows, attachedWindow({ ...opening, hostId: host.id, ...space }, host)] } : project;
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
      const doors = project.doors.map(door => {
        if (door.hostId !== wall.id) return door;
        const { hostId, offset, ...detached } = door;
        return detached;
      });
      return { ...project, walls: remove(project.walls), windows, doors };
    }
  }
}
