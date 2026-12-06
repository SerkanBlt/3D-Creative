import { copyItems } from './clipboard';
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

it('geçersiz boyutları reddeder ve hizalama kapalıyken konumu iki ondalığa yuvarlar', () => {
  const { current: { project } } = updateEditor(createEditor(newProject()), { type: 'add' });
  const object = project.objects[0];
  expect(() => editFurniture(project, object.id, { ...object, w: 0 }, false)).toThrow();
  expect(() => editFurniture(project, object.id, { ...object, x: Infinity }, false)).toThrow();
  expect(editFurniture(project, object.id, object, false)).toBe(project);
  expect(editFurniture(project, object.id, { ...object, x: .123 }, false).objects[0].x).toBe(.12);
});

it('duvarı ve penceresini kopyalar, bağlantıyı yeni duvara taşır ve tek adımda geri alır', () => {
  let editor = updateEditor(createEditor(newProject()), { type: 'addArchitecture', kind: 'walls' });
  editor = updateEditor(editor, { type: 'addArchitecture', kind: 'windows' });
  const { project } = editor.current;
  const items = copyItems(project, [{ kind: 'walls', index: 0 }, { kind: 'windows', index: 0 }]);
  const pasted = updateEditor(editor, { type: 'paste', items, offset: .25 });
  const result = pasted.current.project;
  expect(result.walls[1].id).not.toBe(result.walls[0].id);
  expect(result.windows[1]).toMatchObject({ hostId: result.walls[1].id, offset: result.windows[0].offset });
  expect(result.windows[1].x).toBeCloseTo(result.windows[0].x + .25);
  expect(pasted.current.group).toHaveLength(2);
  expect(updateEditor(pasted, { type: 'undo' }).current.project).toBe(project);
});


it('kilitlenmiş mobilya ve duvarı dosyada korur ve kilitlemeyi geri alır', () => {
  let editor = updateEditor(createEditor(newProject()), { type: 'add' });
  const objectId = editor.current.project.objects[0].id;
  editor = updateEditor(editor, { type: 'toggleLock', id: objectId });
  expect(editor.current.selected).toBe(objectId);
  expect(updateEditor(editor, { type: 'select', id: objectId }).current.selected).toBe(objectId);

  const wallId = { kind: 'walls', index: 0 } as const;
  editor = updateEditor(editor, { type: 'addArchitecture', kind: 'walls' });
  const locked = updateEditor(editor, { type: 'toggleLock', id: wallId });
  expect(locked.current.selected).toEqual(wallId);
  const saved = parseProject(serializeProject(locked.current.project));
  expect(saved.objects[0].locked).toBe(true);
  expect(saved.walls[0].locked).toBe(true);
  expect(updateEditor(locked, { type: 'undo' }).current).toBe(editor.current);
});
