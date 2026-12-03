import { architectureFields, editArchitecture, sameSelection, type Selection } from './architecture';
import type { Project, Wall } from './schema';
import { clingPlacement } from './alignment';

export interface PlanDelta { x: number; y: number }
const zero: PlanDelta = { x: 0, y: 0 };

function wallForWindow(project: Project, selection: Selection) {
  if (typeof selection !== 'object' || selection?.kind !== 'windows') return undefined;
  const hostId = project.windows[selection.index]?.hostId;
  return project.walls.find(wall => wall.id === hostId);
}

function span(project: Project, index: number, wall: Wall) {
  const window = project.windows[index];
  const vertical = wall.d > wall.w;
  const offset = window.offset ?? (vertical ? window.y - wall.y : window.x - wall.x);
  const width = window.width ?? (vertical ? window.d : window.w);
  return { vertical, offset, end: Math.max(0, Math.max(wall.w, wall.d) - width) };
}

export function placementDelta(project: Project, selection: Selection, raw: PlanDelta, snap: boolean): PlanDelta {
  if (selection === null || !Number.isFinite(raw.x) || !Number.isFinite(raw.y)) return zero;
  const item = typeof selection === 'number' ? project.objects.find(object => object.id === selection)
    : project[selection.kind][selection.index];
  if (!item) return zero;
  const coordinate = (value: number, movement: number) => {
    if (movement === 0) return value;
    const target = value + movement;
    const result = snap ? Math.round(target * 20) / 20 : target;
    return Number.isFinite(result) ? result : value;
  };

  if (typeof selection === 'object') {
    const wall = wallForWindow(project, selection);
    if (wall) {
      const { vertical, offset, end } = span(project, selection.index, wall);
      const movement = Math.min(end, Math.max(0, coordinate(offset, vertical ? raw.y : raw.x))) - offset;
      return vertical ? { x: 0, y: movement } : { x: movement, y: 0 };
    }
  }

  return { x: coordinate(item.x, raw.x) - item.x, y: coordinate(item.y, raw.y) - item.y };
}

export function alignedPlacement(project: Project, selection: Selection, raw: PlanDelta, snap: boolean, cling: boolean) {
  const delta = placementDelta(project, selection, raw, snap);
  return cling && selection !== null && !wallForWindow(project, selection) && (raw.x || raw.y)
    ? clingPlacement(project, selection, delta) : { delta, guide: undefined };
}

export function moveSelection(project: Project, selection: Selection, raw: PlanDelta, snap: boolean, cling = false): Project {
  const { delta } = alignedPlacement(project, selection, raw, snap, cling);
  if (selection === null || (!delta.x && !delta.y)) return project;
  if (typeof selection === 'number') {
    return { ...project, objects: project.objects.map(object => object.id === selection
      ? { ...object, x: object.x + delta.x, y: object.y + delta.y } : object) };
  }
  const item = project[selection.kind][selection.index];
  if (!item) return project;
  const values = architectureFields(project, selection);
  const fields: Record<string, number> = {};
  for (const [key, value] of Object.entries(values)) {
    if (typeof value === 'number') fields[key] = value;
  }
  const wall = wallForWindow(project, selection);
  if (wall) {
    const { offset, vertical, end } = span(project, selection.index, wall);
    fields.offset = Math.min(end, Math.max(0, offset + (vertical ? delta.y : delta.x)));
  } else {
    fields.x = item.x + delta.x;
    fields.y = item.y + delta.y;
  }
  return editArchitecture(project, selection, fields, false);
}

export function isMovedTogether(project: Project, selected: Selection, candidate: Selection) {
  if (sameSelection(selected, candidate)) return true;
  const host = wallForWindow(project, candidate);
  return host !== undefined && typeof selected === 'object' && selected?.kind === 'walls'
    && host.id === project.walls[selected.index]?.id;
}
