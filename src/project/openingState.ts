import { basinTypes, chairTypes, fridgeLeaves, fridgeTypes, sofaTypes, tableTypes, toiletTypes } from './modelVariants';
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
  if (item.model === 'fridge') return fridgeLeaves(item.fridgeType ?? 'top');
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
  'tvStand' | 'showerType' | 'showerFace' | 'showerHinge' | 'showerSwing' | 'showerSlide' |
  'fridgeType' | 'fridgeHinge' | 'washerHinge' | 'toiletType' | 'basinType' | 'chairType' | 'tableType' | 'sofaType'>;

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
  const resize = (previous: readonly [string, number, number, number], preset: readonly [string, number, number, number]) => ({
    w: item.w === previous[1] ? preset[1] : item.w,
    d: item.d === previous[2] ? preset[2] : item.d,
    h: item.h === previous[3] ? preset[3] : item.h,
  });

  if (item.model === 'fridge') {
    const previous = item.fridgeType ?? 'top';
    const fridgeType = options.fridgeType ?? previous;
    const fridgeHinge = options.fridgeHinge ?? item.fridgeHinge ?? 'right';
    if (fridgeType !== previous) {
      next = { ...next, ...resize(fridgeTypes[previous], fridgeTypes[fridgeType]), fridgeType, applianceLeaves: undefined };
    }
    if (fridgeHinge !== (item.fridgeHinge ?? 'right')) next = { ...next, fridgeHinge };
  }
  if (item.model === 'washer' && options.washerHinge && options.washerHinge !== (item.washerHinge ?? 'left')) {
    next = { ...next, washerHinge: options.washerHinge };
  }
  if (item.model === 'toilet' && options.toiletType && options.toiletType !== (item.toiletType ?? 'classic')) {
    next = { ...next, ...resize(toiletTypes[item.toiletType ?? 'classic'], toiletTypes[options.toiletType]), toiletType: options.toiletType };
  }
  if (item.model === 'basin' && options.basinType && options.basinType !== (item.basinType ?? 'pedestal')) {
    next = { ...next, ...resize(basinTypes[item.basinType ?? 'pedestal'], basinTypes[options.basinType]), basinType: options.basinType };
  }
  if (item.model === 'chair' && options.chairType && options.chairType !== (item.chairType ?? 'dining')) {
    const previous = !item.chairType && item.d === .55 ? ['Yemek Masası', .48, .55, .88] as const : chairTypes[item.chairType ?? 'dining'];
    next = { ...next, ...resize(previous, chairTypes[options.chairType]), chairType: options.chairType };
  }
  const legacyTable = !item.tableType && item.w === 1.45 && item.d === .8;
  if (item.model === 'table' && options.tableType && (legacyTable || options.tableType !== (item.tableType ?? 'square'))) {
    const previous = legacyTable ? ['Kare', 1.45, .8, .75] as const : tableTypes[item.tableType ?? 'square'];
    next = { ...next, ...resize(previous, tableTypes[options.tableType]), tableType: options.tableType };
  }
  if (item.model === 'sofa' && options.sofaType && options.sofaType !== (item.sofaType ?? 'triple')) {
    next = { ...next, ...resize(sofaTypes[item.sofaType ?? 'triple'], sofaTypes[options.sofaType]), sofaType: options.sofaType };
  }
  if (item.model === 'shower') {
    const showerType = options.showerType ?? item.showerType ?? 'square';
    const showerFace = options.showerFace ?? item.showerFace ?? 'front';
    const showerHinge = options.showerHinge ?? item.showerHinge ?? 'left';
    const showerSwing = options.showerSwing ?? item.showerSwing ?? 'out';
    const showerSlide = options.showerSlide ?? item.showerSlide ?? 'right';
    if (showerSlide !== (item.showerSlide ?? 'right') || showerType !== (item.showerType ?? 'square') || showerFace !== (item.showerFace ?? 'front')
      || showerHinge !== (item.showerHinge ?? 'left') || showerSwing !== (item.showerSwing ?? 'out')) {
      next = { ...next, showerType, showerFace, showerHinge, showerSwing, showerSlide };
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

export function applyDoorMotion(project: Project, selection: Selection, motion: string | undefined, side?: string, direction?: string): Project {
  if (typeof selection !== 'object' || selection?.kind !== 'doors' || (motion !== 'hinged' && motion !== 'sliding')) return project;
  const door = project.doors[selection.index];
  if (!door) return project;
  const openingDirection = direction === 'in' || direction === 'out' ? direction : door.openingDirection;
  const openingSide = side === 'left' || side === 'right' ? side : door.openingSide;
  if ((door.motion ?? 'hinged') === motion && openingSide === door.openingSide && openingDirection === door.openingDirection) return project;
  return { ...project, doors: project.doors.map((item, index) => index === selection.index ? { ...item, motion, openingSide, openingDirection } : item) };
}
