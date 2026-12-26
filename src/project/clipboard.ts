import { roundMeasurement } from './precision';
import type { Selection } from './architecture';
import type { Door, Floor, Furniture, Project, Wall, WindowOpening } from './schema';

export interface SceneClipboard {
  objects: Furniture[];
  walls: Wall[];
  floors: Floor[];
  doors: Door[];
  windows: WindowOpening[];
}

export function copyItems(project: Project, group: Selection[]): SceneClipboard {
  const result: SceneClipboard = { objects: [], walls: [], floors: [], doors: [], windows: [] };
  for (const item of group) {
    if (typeof item === 'number') {
      const object = project.objects.find(entry => entry.id === item);
      if (object) result.objects.push(object);
    } else if (item) {
      switch (item.kind) {
        case 'walls': if (project.walls[item.index]) result.walls.push(project.walls[item.index]); break;
        case 'floors': if (project.floors[item.index]) result.floors.push(project.floors[item.index]); break;
        case 'doors': if (project.doors[item.index]) result.doors.push(project.doors[item.index]); break;
        case 'windows': if (project.windows[item.index]) result.windows.push(project.windows[item.index]); break;
      }
    }
  }
  // Imported models are immutable. Sharing them keeps their decoded geometry and textures usable.
  const { objects, ...rest } = result;
  return { ...structuredClone(rest), objects: objects.map(({ asset, components, ...item }) =>
    ({ ...structuredClone(item), ...(asset && { asset }), ...(components && { components }) })) };
}

export function pasteItems(project: Project, copied: SceneClipboard, shift: number) {
  const group: Selection[] = [];
  const translated = <T extends { x: number; y: number }>(item: T) => ({ ...item, x: roundMeasurement(item.x + shift), y: roundMeasurement(item.y + shift) });
  const newNumber = (used: Set<number>, step: number) => {
    let id = step;
    while (used.has(id)) id += step;
    used.add(id);
    return id;
  };
  const objectIds = new Set(project.objects.map(item => item.id));
  const wallIds = new Set(project.walls.map(item => item.id));
  const wallMap = new Map<number, number>();
  const objects = [...project.objects];
  for (const object of copied.objects.slice(0, Math.max(0, 500 - objects.length))) {
    const id = newNumber(objectIds, 1);
    objects.push({ ...translated(object), id, name: object.name + ' kopyası' });
    group.push(id);
  }
  const walls = [...project.walls];
  for (const wall of copied.walls.slice(0, Math.max(0, 500 - walls.length))) {
    const id = newNumber(wallIds, -1);
    group.push({ kind: 'walls', index: walls.length });
    walls.push({ ...translated(wall), id });
    wallMap.set(wall.id, id);
  }
  const floors = [...project.floors];
  for (const floor of copied.floors.slice(0, Math.max(0, 500 - floors.length))) {
    group.push({ kind: 'floors', index: floors.length });
    floors.push(translated(floor));
  }
  function openings<T extends Door | WindowOpening>(items: T[], source: T[], kind: 'doors' | 'windows', prefix: string) {
    const used = new Set(items.map(item => item.id));
    const next = [...items];
    let suffix = 1;
    for (const item of source.slice(0, Math.max(0, 500 - next.length))) {
      while (used.has(prefix + suffix)) suffix += 1;
      const id = prefix + suffix++;
      const hostId = item.hostId !== undefined ? wallMap.get(item.hostId) : undefined;
      group.push({ kind, index: next.length });
      next.push({ ...translated(item), id, name: item.name + ' kopyası', hostId, offset: hostId === undefined ? undefined : item.offset });
    }
    return next;
  }
  const doors = openings(project.doors, copied.doors, 'doors', 'door-copy-');
  const windows = openings(project.windows, copied.windows, 'windows', 'win-copy-');
  return { project: group.length ? { ...project, objects, walls, floors, doors, windows } : project, group };
}
