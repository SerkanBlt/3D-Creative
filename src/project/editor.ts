import {configurationError} from './configuration';
import { isUnchanged, minSize, roundMeasurement, roundSize, roundStored, toStep, type Snap } from './precision';
import type { Furniture, Project } from './schema';
import type { ModelAsset } from './modelAsset';
import { cacheKey } from '../library/sources';
import { pasteItems, type SceneClipboard } from './clipboard';
import { furnitureCatalog, type FurnitureModel } from './furnitureCatalog';
import { isMaterialColor } from './materials';
import { moveGroup, type PlanDelta } from './movement';
import { addArchitecture, removeArchitecture, sameSelection, type ArchitectureKind, type Selection } from './architecture';
import { isItemLocked, toggleItemLock } from './itemLock';
import { toggleOpening } from './openingState';

export type FurnitureFields = Pick<Furniture, 'x' | 'y' | 'z' | 'w' | 'd' | 'h' | 'a'>;
export const furnitureFields = ['x', 'y', 'z', 'w', 'd', 'h', 'a'] as const;

export function editFurniture(project: Project, id: number, fields: FurnitureFields, snap: Snap, color?: string) {
  if (!furnitureFields.every(key => Number.isFinite(fields[key]))) {
    throw new Error('Bütün ölçü ve konum alanlarına bir sayı girin.');
  }
  if (fields.w < minSize || fields.w > 10 || fields.d < minSize || fields.d > 10 ||
      fields.h < minSize || fields.h > 10 || Math.abs(fields.z) > 10) {
    throw new Error('Boyutlar 0,001–10 m, yükseklik konumu −10–10 m arasında olmalı.');
  }
  const object = project.objects.find(item => item.id === id);
  if (!object) return project;
  if (color !== undefined && !isMaterialColor(color)) throw new Error('Geçerli bir renk seçin.');
  // Editing color or dimensions must not move an edge aligned off the grid.
  const position = (key:'x'|'y'|'z') => {
    const value=fields[key];
    if(isUnchanged(value,object[key]))return object[key];
    return snap===true ? toStep(value,snap) : roundStored(value,snap);
  };
  const size = (key:'w'|'d'|'h') => {
    const value=fields[key];
    if(isUnchanged(value,object[key]))return object[key];
    return snap==='fine' ? toStep(value,snap) : roundSize(value);
  };
  const next = { x: position('x'), y: position('y'), z: position('z'),
    w: size('w'), d: size('d'), h: size('h'), a: roundMeasurement(fields.a),
    color: color ?? object.color };
  if (object.color === next.color && furnitureFields.every(key => object[key] === next[key])) return project;
  return { ...project, objects: project.objects.map(item => item.id === id ? { ...item, ...next } : item) };
}

interface Snapshot {
  project: Project;
  selected: Selection;
  group: Selection[];
}

export interface Editor {
  warning?:string;
  current: Snapshot;
  past: Snapshot[];
  future: Snapshot[];
}

type Action =
  | { type: 'open'; project: Project }
  | { type: 'hydrate'; assets: Map<string, ModelAsset> }
  | { type: 'select'; id: Selection; extend?: boolean; preserve?: boolean }
  | { type: 'edit'; project: Project }
  | { type: 'move'; id: Selection; delta: PlanDelta; snap: Snap; cling?: boolean; group?: Selection[] }
  | { type: 'add'; imported?: Pick<Furniture,'asset'|'library'|'origins'|'name'|'color'|'w'|'d'|'h'>; model?: FurnitureModel; shape?: 'box' | 'cylinder'; position?: { x: number; y: number; z: number } }
  | { type: 'paste'; items: SceneClipboard; offset: number }
  | { type: 'addArchitecture'; kind: ArchitectureKind }
  | { type: 'rename'; id: Selection; name: string }
  | { type: 'toggleLock'; id: Selection }
  | { type: 'toggleVisibility'; id: Selection }
  | { type: 'toggleOpening'; id: Selection; leaf?: number }
  | { type: 'delete' }
  | { type: 'undo' }
  | { type: 'redo' };

export function createEditor(project: Project): Editor {
  return { current: { project, selected: null, group: [] }, past: [], future: [] };
}

function commit(editor: Editor, current: Snapshot): Editor {
  if (editor.current.project === current.project) return editor;
  for(const item of current.project.objects){
    if(!item.studioParts&&!item.components&&!item.rules)continue;
    const error=configurationError(item);
    if(error)return {...editor,warning:item.name+' · '+error};
  }
  return { current, past: [...editor.past.slice(-99), editor.current], future: [] };
}

export function updateEditor(editor: Editor, action: Action): Editor {
  if(editor.warning)editor={...editor,warning:undefined};
  const { project, selected, group } = editor.current;
  switch (action.type) {
    case 'open':
      return createEditor(action.project);
    case 'hydrate': {
      // Downloaded geometry is not an edit. Fill it in everywhere so that undo keeps working.
      const filled = new Map<Furniture, Furniture>();
      const fill = (snapshot: Snapshot): Snapshot => {
        let changed = false;
        const objects = snapshot.project.objects.map(item => {
          const asset = item.library && !item.asset ? action.assets.get(cacheKey(item.library)) : undefined;
          if (!asset) return item;
          changed = true;
          let next = filled.get(item);
          if (!next) filled.set(item, next = { ...item, asset });
          return next;
        });
        return changed ? { ...snapshot, project: { ...snapshot.project, objects } } : snapshot;
      };
      return { ...editor, current: fill(editor.current), past: editor.past.map(fill), future: editor.future.map(fill) };
    }
    case 'select': {
      if (action.id === null) return { ...editor, current: { project, selected: null, group: [] } };
      const contains = group.some(item => sameSelection(item, action.id));
      const next = action.extend ? contains ? group.filter(item => !sameSelection(item, action.id)) : [...group, action.id]
        : action.preserve && contains ? group : [action.id];
      const primary = action.extend && contains ? next.at(-1) ?? null : action.id;
      return { ...editor, current: { project, selected: primary, group: next } };
    }
    case 'edit':
      return commit(editor, { project: action.project, selected, group });
    case 'move': {
      if (isItemLocked(project, action.id)) return editor;
      const members = (action.group?.length ? action.group : [action.id]).filter(id => !isItemLocked(project, id));
      return commit(editor, { project: moveGroup(project, members, action.id, action.delta, action.snap, action.cling ?? false),
        selected: action.id, group: members });
    }
    case 'paste': {
      const pasted = pasteItems(project, action.items, action.offset);
      return commit(editor, { ...pasted, selected: pasted.group.at(-1) ?? null });
    }
    case 'add': {
      if (project.objects.length >= 500) return editor;
      const ids = new Set(project.objects.map(item => item.id));
      let id = 1;
      while (ids.has(id)) id += 1;
      const floor = project.floors.find(item => !item.hidden);
      const preset = action.model ? furnitureCatalog[action.model] : undefined;
      const shapeName = action.shape === 'cylinder' ? 'Silindir' : action.shape === 'box' ? 'Kutu' : 'Mobilya';
      const object: Furniture = {
        id, name: (preset?.label ?? shapeName) + ' ' + id, color: preset?.color ?? '#668975',
        x: roundMeasurement(action.position?.x ?? (floor ? floor.x + floor.w / 2 : 0)),
        y: roundMeasurement(action.position?.y ?? (floor ? floor.y + floor.d / 2 : 0)),
        z: roundMeasurement(action.position?.z ?? floor?.z ?? 0),
        w: preset?.w ?? 1, d: preset?.d ?? (action.shape === 'cylinder' ? 1 : .6), h: preset?.h ?? .75, a: 0,
        ...action.imported,
        ...(action.model ? { model: action.model } : {}),
        ...(action.shape ? { shape: action.shape } : {}),
      };
      return commit(editor, { project: { ...project, objects: [...project.objects, object] }, selected: id, group: [id] });
    }
    case 'addArchitecture': {
      const id = { kind: action.kind, index: project[action.kind].length };
      return commit(editor, { project: addArchitecture(project, action.kind, selected), selected: id, group: [id] });
    }
    case 'rename': {
      const { id } = action;
      const name = action.name.trim();
      if (id === null || !name || isItemLocked(project, id)) return editor;
      if (typeof id === 'number') {
        const object = project.objects.find(item => item.id === id);
        if (!object || name === object.name) return editor;
        const objects = project.objects.map(item => item === object ? { ...item, name } : item);
        return commit(editor, { project: { ...project, objects }, selected, group });
      }
      const items = project[id.kind];
      const item = items[id.index];
      if (!item || name === item.name) return editor;
      const renamed = items.map((entry, index) => index === id.index ? { ...entry, name } : entry);
      return commit(editor, { project: { ...project, [id.kind]: renamed }, selected, group });
    }
    case 'toggleLock': {
      const next = toggleItemLock(project, action.id);
      return commit(editor, { project: next, group, selected });
    }
    case 'toggleVisibility': {
      const id = action.id;
      if (id === null) return editor;
      if (typeof id === 'number') {
        if (!project.objects.some(item => item.id === id)) return editor;
        const objects = project.objects.map(item => item.id === id ? { ...item, hidden: !item.hidden } : item);
        return commit(editor, { project: { ...project, objects }, selected, group });
      }
      const items = project[id.kind];
      if (!items[id.index]) return editor;
      const next = items.map((item, index) => index === id.index ? { ...item, hidden: !item.hidden } : item);
      return commit(editor, { project: { ...project, [id.kind]: next }, selected, group });
    }
    case 'toggleOpening':
      if (isItemLocked(project, action.id)) return editor;
      return commit(editor, { project: toggleOpening(project, action.id, action.leaf), selected: action.id, group: action.id === null ? [] : [action.id] });
    case 'delete':
      if (selected === null || isItemLocked(project, selected)) return editor;
      if (typeof selected === 'object') {
        return commit(editor, { project: removeArchitecture(project, selected), selected: null, group: [] });
      }
      return commit(editor, { project: { ...project, objects: project.objects.filter(item => item.id !== selected) }, selected: null, group: [] });
    case 'undo': {
      const current = editor.past.at(-1);
      return current ? { current, past: editor.past.slice(0, -1), future: [editor.current, ...editor.future] } : editor;
    }
    case 'redo': {
      const current = editor.future[0];
      return current ? { current, past: [...editor.past, editor.current], future: editor.future.slice(1) } : editor;
    }
  }
}
