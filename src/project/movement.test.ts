import { expect, it } from 'vitest';
import { createEditor, updateEditor } from './editor';
import { addArchitecture } from './architecture';
import { isMovedTogether, moveSelection, placementDelta } from './movement';
import { newProject } from './project';

it('taşımada sadece yatay konumu hizalar ve bir adımda geri alır', () => {
  const initial = updateEditor(createEditor(newProject()), { type: 'add' });
  const original = initial.current.project.objects[0];
  original.z = .123;
  const moved = updateEditor(initial, { type: 'move', id: original.id, delta: { x: .127, y: -.08 }, snap: true });
  expect(moved.current.project.objects[0]).toMatchObject({ x: .15, y: -.1, z: .123 });
  expect(updateEditor(moved, { type: 'undo' }).current.project).toBe(initial.current.project);
  expect(moveSelection(initial.current.project, original.id, { x: 0, y: 0 }, true)).toBe(initial.current.project);
});

it('bağlı pencereyi duvar boyunca sınırlar ve duvarla birlikte taşır', () => {
  const wall = { kind: 'walls', index: 0 } as const;
  const window = { kind: 'windows', index: 0 } as const;
  const project = addArchitecture(addArchitecture(newProject(), 'walls', null), 'windows', wall);
  expect(placementDelta(project, window, { x: 10, y: 2 }, false)).toEqual({ x: 3, y: 0 });
  const moved = moveSelection(project, window, { x: .673, y: 2 }, false);
  expect(moved.windows[0]).toMatchObject({ offset: .673, x: .673, y: 0 });
  expect(isMovedTogether(moved, wall, window)).toBe(true);
  const movedWall = moveSelection(moved, wall, { x: 1, y: .5 }, false);
  expect(movedWall.windows[0]).toMatchObject({ offset: .673, x: 1.673, y: .5 });
});
