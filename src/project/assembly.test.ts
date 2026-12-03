import { expect, it } from 'vitest';
import { addArchitecture } from './architecture';
import { createEditor, updateEditor } from './editor';
import { cabinetLeafOpen, toggleOpening } from './openingState';
import { newProject, parseProject, serializeProject } from './project';
import { applyWindowOptions, partition } from './windowLayout';

it('açıklıkları boş duvar aralığına yerleştirir ve grubu tek adımda taşır', () => {
  const wall = { kind: 'walls', index: 0 } as const;
  const door = { kind: 'doors', index: 0 } as const;
  let state = updateEditor(createEditor(newProject()), { type: 'addArchitecture', kind: 'walls' });
  state = updateEditor(state, { type: 'addArchitecture', kind: 'doors' });
  expect(state.current.project.doors[0]).toMatchObject({ hostId: -1, offset: 0, y: .075 });
  state = updateEditor(state, { type: 'select', id: wall });
  state = updateEditor(state, { type: 'addArchitecture', kind: 'windows' });
  expect(state.current.project.windows[0]).toMatchObject({ hostId: -1, offset: .9 });
  state = updateEditor(state, { type: 'select', id: wall });
  state = updateEditor(state, { type: 'select', id: door, extend: true });
  const moved = updateEditor(state, { type: 'move', id: door, group: state.current.group,
    delta: { x: 2, y: 1 }, snap: false });
  const saved = parseProject(serializeProject(moved.current.project));
  expect(saved.walls[0]).toMatchObject({ x: 2, y: 1 });
  expect(saved.doors[0]).toMatchObject({ x: 2, y: 1.075, hostId: -1, offset: 0 });
  expect(saved.windows[0]).toMatchObject({ x: 2.9, y: 1, hostId: -1 });
  expect(updateEditor(moved, { type: 'undo' }).current.project).toBe(state.current.project);
});

it('bölüm oranlarını ve bağımsız dolap kapağı durumunu JSON kaydında taşır', () => {
  const item = updateEditor(createEditor(newProject()), { type: 'add', model: 'cabinet' });
  const project = addArchitecture(item.current.project, 'windows', null);
  const layout = { rows: [1, 2], columns: [2, 1, 1] };
  const changed = applyWindowOptions(project, { kind: 'windows', index: 0 }, 'hinged', layout);
  const saved = parseProject(serializeProject(toggleOpening(changed, item.current.selected, 1)));
  expect(saved.windows[0]).toMatchObject({ motion: 'hinged', grid: layout });
  expect(partition(layout.columns, 2).map(cell => cell.size)).toEqual([1, .5, .5]);
  expect(cabinetLeafOpen(saved.objects[0], 0)).toBe(false);
  expect(cabinetLeafOpen(saved.objects[0], 1)).toBe(true);
});
