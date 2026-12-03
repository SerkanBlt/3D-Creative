import type { Selection } from './architecture';
import type { Furniture, Project } from './schema';

export function cabinetDoorCount(item: Furniture) {
  return typeof item.cabinetDoors === 'number' && Number.isFinite(item.cabinetDoors)
    ? Math.max(1, Math.min(4, Math.round(item.cabinetDoors))) : 2;
}

export function openingIsOpen(project: Project, selection: Selection): boolean | undefined {
  if (selection === null) return undefined;
  if (typeof selection === 'number') {
    const object = project.objects.find(entry => entry.id === selection);
    return object?.model === 'cabinet' ? object.cabinetOpen === true : undefined;
  }
  if (selection.kind === 'doors') {
    const door = project.doors[selection.index];
    return door ? door.isOpen !== false : undefined;
  }
  if (selection.kind === 'windows') {
    const window = project.windows[selection.index];
    return window ? window.isOpen === true : undefined;
  }
  return undefined;
}

export function toggleOpening(project: Project, selection: Selection): Project {
  if (selection === null) return project;
  const open = openingIsOpen(project, selection);
  if (open === undefined) return project;
  if (typeof selection === 'number') {
    return { ...project, objects: project.objects.map(item =>
      item.id === selection ? { ...item, cabinetOpen: !open } : item) };
  }
  if (selection.kind === 'doors') {
    return { ...project, doors: project.doors.map((item, index) =>
      index === selection.index ? { ...item, isOpen: !open } : item) };
  }
  if (selection.kind === 'windows') {
    return { ...project, windows: project.windows.map((item, index) =>
      index === selection.index ? { ...item, isOpen: !open } : item) };
  }
  return project;
}

export interface FurnitureOptions { cabinetDoors?: number; bedSize?: 'single' | 'double' }

export function applyFurnitureOptions(project: Project, id: number, options: FurnitureOptions) {
  const item = project.objects.find(entry => entry.id === id);
  if (!item) return project;
  let next = item;
  if (item.model === 'cabinet' && options.cabinetDoors !== undefined && Number.isInteger(options.cabinetDoors)
      && options.cabinetDoors >= 1 && options.cabinetDoors <= 4 && cabinetDoorCount(item) !== options.cabinetDoors) {
    next = { ...item, cabinetDoors: options.cabinetDoors };
  }
  if (item.model === 'bed' && options.bedSize && (item.bedSize ?? 'double') !== options.bedSize) {
    next = { ...item, bedSize: options.bedSize, w: options.bedSize === 'single' ? .9 : 1.6 };
  }
  return next === item ? project : { ...project, objects: project.objects.map(entry => entry.id === id ? next : entry) };
}

export function applyDoorMotion(project: Project, selection: Selection, motion: string | undefined): Project {
  if (typeof selection !== 'object' || selection?.kind !== 'doors' || (motion !== 'hinged' && motion !== 'sliding')) return project;
  const door = project.doors[selection.index];
  if (!door || (door.motion ?? 'hinged') === motion) return project;
  return { ...project, doors: project.doors.map((item, index) => index === selection.index ? { ...item, motion } : item) };
}
