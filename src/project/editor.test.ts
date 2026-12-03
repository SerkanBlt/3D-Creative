import { expect, it } from 'vitest';
import { createEditor, editFurniture, updateEditor } from './editor';
import { newProject, parseProject, serializeProject } from './project';

it('ekleme, hizalama, boyutlandırma ve silmeyi geçmişle birlikte işler', () => {
  const initial = createEditor(newProject());
  const added = updateEditor(initial, { type: 'add' });
  const object = added.current.project.objects[0];
  const edited = editFurniture(added.current.project, object.id,
    { ...object, x: .13, y: -.08, z: .22, w: 1.4, a: 35 }, true);
  const moved = updateEditor(added, { type: 'edit', project: edited });
  expect(parseProject(serializeProject(moved.current.project)).objects[0]).toMatchObject({
    x: .15, y: -.1, z: .2, w: 1.4, a: 35,
  });
  const deleted = updateEditor(moved, { type: 'delete' });
  expect(deleted.current.project.objects).toHaveLength(0);
  const undone = updateEditor(deleted, { type: 'undo' });
  expect(undone.current).toEqual(moved.current);
  expect(updateEditor(undone, { type: 'redo' }).current).toEqual(deleted.current);
  expect(updateEditor(undone, { type: 'add' }).future).toEqual([]);
});

it('geçersiz boyutları reddeder ve hizalama kapalıyken hassas konumu korur', () => {
  const { current: { project } } = updateEditor(createEditor(newProject()), { type: 'add' });
  const object = project.objects[0];
  expect(() => editFurniture(project, object.id, { ...object, w: 0 }, false)).toThrow();
  expect(() => editFurniture(project, object.id, { ...object, x: Infinity }, false)).toThrow();
  expect(editFurniture(project, object.id, object, false)).toBe(project);
  expect(editFurniture(project, object.id, { ...object, x: .123 }, false).objects[0].x).toBe(.123);
});
