import { expect, it } from 'vitest';
import { addArchitecture } from './architecture';
import { createEditor, updateEditor } from './editor';
import { newProject, parseProject, serializeProject } from './project';
import { snapResize } from './alignment';
import { transformSelection, transformTarget } from './transforms';

it('dönmüş mobilyanın karşı kenarını sabit tutar ve yükseklik konumunu kaydeder', () => {
  const editor = updateEditor(createEditor(newProject()), { type: 'add' });
  const { project, selected } = editor.current;
  const rotated = transformSelection(project, selected, 'rotate', 90, true);
  const wider = transformSelection(rotated, selected, 'right', .5, false);
  expect(wider.objects[0]).toMatchObject({ a: 90, w: 1.5 });
  expect(wider.objects[0].x).toBeCloseTo(0);
  expect(wider.objects[0].y).toBeCloseTo(.25);
  const lifted = transformSelection(wider, selected, 'elevate', .26, true);
  expect(lifted.objects[0].z).toBe(.25);
  const committed = updateEditor(editor, { type: 'edit', project: lifted });
  expect(updateEditor(committed, { type: 'undo' }).current.project).toBe(project);
});

it('duvarı döndürür, bağlı pencerenin kenarını sabit tutar ve kapının kotunu korur', () => {
  const wall = { kind: 'walls', index: 0 } as const;
  const window = { kind: 'windows', index: 0 } as const;
  const door = { kind: 'doors', index: 0 } as const;
  const project = addArchitecture(addArchitecture(addArchitecture(newProject(), 'walls', null), 'windows', wall), 'doors', null);
  const rotated = transformSelection(project, wall, 'rotate', 90, false);
  expect(rotated.walls[0]).toMatchObject({ w: .15, d: 4 });
  expect(rotated.windows[0]).toMatchObject({ w: .15, d: 1, offset: 0 });
  const windowSized = transformSelection(rotated, window, 'left', -.4, false);
  expect(windowSized.windows[0].width).toBeCloseTo(.6);
  expect(windowSized.windows[0].offset).toBeCloseTo(.4);
  const lifted = transformSelection(windowSized, door, 'elevate', .4, false);
  const taller = transformSelection(lifted, door, 'height', .15, false);
  const saved = parseProject(serializeProject(taller));
  expect(saved.doors[0].z).toBeCloseTo(.4);
  expect(saved.doors[0].h).toBeCloseTo(2.3);
});

it('boyutlandırılan kenarı yakındaki ızgara dışı kenara hizalar', () => {
  let editor = updateEditor(createEditor(newProject()), { type: 'add' });
  editor = updateEditor(editor, { type: 'add', position: { x: 1.27, y: 0, z: 0 } });
  const { project } = editor.current;
  const target = transformTarget(project, 1)!;
  const amount = snapResize(project, 1, target, 'right', .22)!;
  const resized = transformSelection(project, 1, 'right', amount, false).objects[0];
  expect(resized).toMatchObject({ x: .14, w: 1.27 });
  expect(Math.abs(resized.x + resized.w / 2 - .77)).toBeLessThan(.006);
  expect(Math.abs(resized.x - resized.w / 2 + .5)).toBeLessThan(.006);
  expect(snapResize(project, 1, target, 'right', -.35)).toBeUndefined();
});
