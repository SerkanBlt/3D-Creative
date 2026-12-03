import type { Footprint, Project } from './schema';
import { sameSelection, type Selection } from './architecture';

export interface AlignmentGuide { x?: number; y?: number; z: number }
interface Edges { minX: number; maxX: number; minY: number; maxY: number; z: number }
const reach = .13;

function rectangle(item: Footprint, z: number): Edges {
  return { minX: item.x, maxX: item.x + item.w, minY: item.y, maxY: item.y + item.d, z };
}

function rotated(item: Footprint, z: number, a: number): Edges {
  const angle = a * Math.PI / 180;
  const cosine = Math.abs(Math.cos(angle));
  const sine = Math.abs(Math.sin(angle));
  const w = cosine * item.w + sine * item.d;
  const d = sine * item.w + cosine * item.d;
  return rectangle({ x: item.x - w / 2, y: item.y - d / 2, w, d }, z);
}

function selectionEdges(project: Project, selection: Exclude<Selection, null>): Edges | undefined {
  if (typeof selection === 'number') {
    const item = project.objects.find(object => object.id === selection);
    return item && rotated(item, item.z, item.a);
  }
  const { kind, index } = selection;
  if (kind === 'doors') {
    const door = project.doors[index];
    if (!door) return;
    const slid = door.motion === 'sliding';
    const a = slid || door.isOpen === false ? door.closed : door.open;
    const distance = door.len * (slid && door.isOpen !== false ? 1.5 : .5);
    return rotated({ x: door.x + Math.cos(a * Math.PI / 180) * distance,
      y: door.y + Math.sin(a * Math.PI / 180) * distance, w: door.len, d: .04 }, door.z ?? 0, a);
  }
  if (kind === 'windows') {
    const window = project.windows[index];
    return window && rectangle(window, window.sill + (project.walls.find(wall => wall.id === window.hostId)?.z ?? 0));
  }
  const item = project[kind][index];
  return item && rectangle(item, item.z);
}

export function clingPlacement(project: Project, selected: Exclude<Selection, null>, delta: { x: number; y: number }, ignored: Selection[] = []) {
  const target = selectionEdges(project, selected);
  if (!target) return { delta };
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

  for (const item of project.objects) {
    if (item.id !== selected && !ignored.includes(item.id)) match(rotated(item, item.z, item.a));
  }
  for (const kind of ['walls', 'floors', 'doors', 'windows'] as const) {
    project[kind].forEach((_, index) => {
      const candidate = { kind, index };
      if (sameSelection(selected, candidate) || ignored.some(item => sameSelection(item, candidate))) return;
      if ((kind === 'windows' || kind === 'doors') && [selected, ...ignored].some(item =>
        typeof item === 'object' && item?.kind === 'walls'
        && project[kind][index].hostId === project.walls[item.index]?.id)) return;
      const edges = selectionEdges(project, { kind, index });
      if (edges) match(edges);
    });
  }
  const { x, y } = axes;
  const guide: AlignmentGuide | undefined = x || y ? { x: x?.line, y: y?.line, z: target.z + .035 } : undefined;
  return { delta: { x: delta.x + (x?.correction ?? 0), y: delta.y + (y?.correction ?? 0) }, guide };
}
