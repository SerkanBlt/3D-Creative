import type { Selection } from './architecture';
import type { Furniture, Project } from './schema';
import { windowLayout, windowPanes } from './windowLayout';

export function cabinetDoorCount(item: Furniture) {
  return typeof item.cabinetDoors === 'number' && Number.isFinite(item.cabinetDoors)
    ? Math.max(1, Math.min(4, Math.round(item.cabinetDoors))) : 2;
}

export function cabinetLeafOpen(item: Furniture, index: number) {
  return typeof item.cabinetLeaves?.[index] === 'boolean' ? item.cabinetLeaves[index] : item.cabinetOpen === true;
}

export function furnitureDoorCount(item: Furniture) {
  if (item.model === 'cabinet') return cabinetDoorCount(item);
  if (item.model === 'fridge') return 2;
  return ['washer', 'dryer', 'oven', 'microwave', 'dishwasher', 'shower'].includes(item.model ?? '') ? 1 : 0;
}

export function furnitureLeafOpen(item: Furniture, index: number) {
  return item.model === 'cabinet' ? cabinetLeafOpen(item, index) : item.applianceLeaves?.[index] === true;
}

export function openingIsOpen(project: Project, selection: Selection): boolean | undefined {
  if (selection === null) return undefined;
  if (typeof selection === 'number') {
    const object = project.objects.find(entry => entry.id === selection);
    const count = object ? furnitureDoorCount(object) : 0;
    return count && object ? Array.from({ length: count }, (_, i) => i).some(i => furnitureLeafOpen(object, i)) : undefined;
  }
  if (selection.kind === 'doors') {
    const door = project.doors[selection.index];
    return door ? door.isOpen !== false : undefined;
  }
  if (selection.kind === 'windows') {
    const window = project.windows[selection.index];
    const panes = window ? windowPanes(window) : [];
    return panes.length ? panes.some(pane => pane.open) : undefined;
  }
  return undefined;
}

export function toggleOpening(project: Project, selection: Selection, leaf?: number): Project {
  if (selection === null) return project;
  const open = openingIsOpen(project, selection);
  if (open === undefined) return project;
  if (typeof selection === 'number') {
    return { ...project, objects: project.objects.map(item => {
      if (item.id !== selection) return item;
      const count = furnitureDoorCount(item);
      if (leaf !== undefined && (!Number.isInteger(leaf) || leaf < 0 || leaf >= count)) return item;
      const leaves = Array.from({ length: count }, (_, index) => leaf === undefined ? !open
        : index === leaf ? !furnitureLeafOpen(item, index) : furnitureLeafOpen(item, index));
      if (item.model === 'cabinet') return leaf === undefined
        ? { ...item, cabinetOpen: !open, cabinetLeaves: undefined } : { ...item, cabinetLeaves: leaves };
      return { ...item, applianceLeaves: leaves };
    }) };
  }
  if (selection.kind === 'doors') {
    return { ...project, doors: project.doors.map((item, index) =>
      index === selection.index ? { ...item, isOpen: !open } : item) };
  }
  if (selection.kind === 'windows') {
    const window = project.windows[selection.index];
    const columns = windowLayout(window).columns.length;
    const panes = windowPanes(window);
    const selected = leaf === undefined ? panes : panes.filter(pane => pane.row * columns + pane.column === leaf);
    if (!selected.length) return project;
    const next = panes.map(pane => selected.includes(pane)
      ? { ...pane, open: leaf === undefined ? !open : !pane.open } : pane);
    return { ...project, windows: project.windows.map((item, index) =>
      index === selection.index ? { ...item, isOpen: next.some(pane => pane.open), panes: next } : item) };
  }
  return project;
}

export type FurnitureOptions = Pick<Furniture, 'cabinetDoors' | 'bedSize' | 'shelfRows' | 'shelfColumns' |
  'tvStand' | 'showerType' | 'showerFace' | 'showerHinge' | 'showerSwing'>;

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
  if (item.model === 'tv' && options.tvStand !== undefined && options.tvStand !== (item.tvStand ?? true)) {
    next = { ...next, tvStand: options.tvStand };
  }
  if (item.model === 'shower') {
    const showerType = options.showerType ?? item.showerType ?? 'square';
    const showerFace = options.showerFace ?? item.showerFace ?? 'front';
    const showerHinge = options.showerHinge ?? item.showerHinge ?? 'left';
    const showerSwing = options.showerSwing ?? item.showerSwing ?? 'out';
    if (showerType !== (item.showerType ?? 'square') || showerFace !== (item.showerFace ?? 'front')
      || showerHinge !== (item.showerHinge ?? 'left') || showerSwing !== (item.showerSwing ?? 'out')) {
      next = { ...next, showerType, showerFace, showerHinge, showerSwing };
    }
  }
  if (item.model === 'shelf') {
    for (const key of ['shelfRows', 'shelfColumns'] as const) {
      const count = options[key];
      if (count !== undefined && Number.isInteger(count) && count >= 1 && count <= 8 && next[key] !== count) {
        next = { ...next, [key]: count };
      }
    }
  }
  return next === item ? project : { ...project, objects: project.objects.map(entry => entry.id === id ? next : entry) };
}

export function applyDoorMotion(project: Project, selection: Selection, motion: string | undefined, side?: string): Project {
  if (typeof selection !== 'object' || selection?.kind !== 'doors' || (motion !== 'hinged' && motion !== 'sliding')) return project;
  const door = project.doors[selection.index];
  if (!door) return project;
  const openingSide = side === 'left' || side === 'right' ? side : door.openingSide;
  if ((door.motion ?? 'hinged') === motion && openingSide === door.openingSide) return project;
  return { ...project, doors: project.doors.map((item, index) => index === selection.index ? { ...item, motion, openingSide } : item) };
}
