import { roundStored, toStep, type Snap } from './precision';
import { architectureFields, editArchitecture, sameSelection, type Selection } from './architecture';
import type { Project } from './schema';
import { clingPlacement } from './alignment';

export interface PlanDelta { x: number; y: number }
const zero: PlanDelta = { x: 0, y: 0 };

function attachedSpan(project: Project, selection: Selection) {
  if (typeof selection !== 'object' || !selection ||
      (selection.kind !== 'windows' && selection.kind !== 'doors')) return undefined;
  const index = selection.index;
  const item = project[selection.kind][index];
  const wall = project.walls.find(wall => wall.id === item?.hostId);
  if (!item || !wall) return undefined;
  const vertical = wall.d > wall.w;
  const offset = item.offset ?? (vertical ? item.y - wall.y : item.x - wall.x);
  const width = 'len' in item ? item.len : item.width ?? (vertical ? item.d : item.w);
  return { wall, vertical, offset, end: Math.max(0, Math.max(wall.w, wall.d) - width) };
}

export function placementDelta(project: Project, selection: Selection, raw: PlanDelta, snap: Snap): PlanDelta {
  if (selection === null || !Number.isFinite(raw.x) || !Number.isFinite(raw.y)) return zero;
  const item = typeof selection === 'number' ? project.objects.find(object => object.id === selection)
    : project[selection.kind][selection.index];
  if (!item) return zero;
  const coordinate = (value: number, movement: number) => {
    if (movement === 0) return value;
    const target = value + movement;
    const result = toStep(target, snap);
    return Number.isFinite(result) ? result : value;
  };

  if (typeof selection === 'object') {
    const attached = attachedSpan(project, selection);
    if (attached) {
      const { vertical, offset, end } = attached;
      const movement = Math.min(end, Math.max(0, coordinate(offset, vertical ? raw.y : raw.x))) - offset;
      return vertical ? { x: 0, y: movement } : { x: movement, y: 0 };
    }
  }

  return { x: coordinate(item.x, raw.x) - item.x, y: coordinate(item.y, raw.y) - item.y };
}

export function alignedPlacement(project: Project, selection: Selection, raw: PlanDelta, snap: Snap, cling: boolean, ignored: Selection[] = []) {
  const delta = placementDelta(project, selection, raw, snap);
  return cling && selection !== null && !attachedSpan(project, selection) && (raw.x || raw.y)
    ? clingPlacement(project, selection, delta, ignored) : { delta, guide: undefined };
}

export function moveSelection(project: Project, selection: Selection, raw: PlanDelta, snap: Snap, cling = false): Project {
  const { delta } = alignedPlacement(project, selection, raw, snap, cling);
  if (selection === null || (!delta.x && !delta.y)) return project;
  if (typeof selection === 'number') {
    return { ...project, objects: project.objects.map(object => object.id === selection
      ? { ...object, x: delta.x ? roundStored(object.x + delta.x, snap) : object.x,
        y: delta.y ? roundStored(object.y + delta.y, snap) : object.y } : object) };
  }
  const item = project[selection.kind][selection.index];
  if (!item) return project;
  const values = architectureFields(project, selection);
  const fields: Record<string, number> = {};
  for (const [key, value] of Object.entries(values)) {
    if (typeof value === 'number') fields[key] = value;
  }
  const attached = attachedSpan(project, selection);
  if (attached) {
    const { offset, vertical, end } = attached;
    fields.offset = Math.min(end, Math.max(0, offset + (vertical ? delta.y : delta.x)));
  } else {
    fields.x = item.x + delta.x;
    fields.y = item.y + delta.y;
  }
  return editArchitecture(project, selection, fields, snap === 'fine' ? snap : false);
}

function groupLeaders(project: Project, items: Selection[]) {
  return items.filter(item => {
    const attached = attachedSpan(project, item);
    return !attached || !items.some(other => typeof other === 'object' && other?.kind === 'walls'
      && project.walls[other.index]?.id === attached.wall.id);
  });
}

export function groupPlacement(project: Project, items: Selection[], anchor: Selection, raw: PlanDelta, snap: Snap, cling: boolean) {
  const leaders = groupLeaders(project, items);
  const base = leaders.some(item => sameSelection(item, anchor)) ? anchor : leaders[0] ?? null;
  const placement = alignedPlacement(project, base, raw, snap, cling, items);
  const delta = leaders.reduce((movement, item) => attachedSpan(project, item)
    ? placementDelta(project, item, movement, snap === 'fine' ? snap : false) : movement, placement.delta);
  return { delta, guide: delta.x === placement.delta.x && delta.y === placement.delta.y ? placement.guide : undefined };
}

export function moveGroup(project: Project, items: Selection[], anchor: Selection, raw: PlanDelta, snap: Snap, cling: boolean) {
  const { delta } = groupPlacement(project, items, anchor, raw, snap, cling);
  if (!delta.x && !delta.y) return project;
  return groupLeaders(project, items).reduce((next, item) => moveSelection(next, item, delta, snap === 'fine' ? snap : false), project);
}

export function isMovedTogether(project: Project, selected: Selection, candidate: Selection) {
  if (sameSelection(selected, candidate)) return true;
  const host = attachedSpan(project, candidate)?.wall;
  return host !== undefined && typeof selected === 'object' && selected?.kind === 'walls'
    && host.id === project.walls[selected.index]?.id;
}
