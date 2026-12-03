import { expect, it } from 'vitest';
import { addArchitecture, editArchitecture, removeArchitecture } from './architecture';
import { newProject, parseProject, serializeProject } from './project';

it('duvara bağlı pencereyi duvarla taşır, boyutlandırır ve silmede ayırır', () => {
  const selection = { kind: 'walls', index: 0 } as const;
  const wall = addArchitecture(newProject(), 'walls', null);
  const project = addArchitecture(wall, 'windows', selection);
  const window = editArchitecture(project, { kind: 'windows', index: 0 },
    { width: 1.1, offset: .73, sill: .6, height: 1.4 }, true);
  expect(window.windows[0]).toMatchObject({ x: .75, w: 1.1, hostId: -1 });

  const moved = editArchitecture(window, selection, { x: 2.03, y: 3, w: .15, d: .8, z: .2, h: 2.4 }, true);
  expect(moved.windows[0]).toMatchObject({ x: 2.05, y: 3, w: .15, d: .8, width: .8, offset: 0 });
  expect(parseProject(serializeProject(moved)).windows).toEqual(moved.windows);
  const detached = removeArchitecture(moved, selection);
  expect(detached.walls).toEqual([]);
  expect(detached.windows[0]).toMatchObject({ x: 2.05, y: 3 });
  expect(detached.windows[0]).not.toHaveProperty('hostId');
  expect(parseProject(serializeProject(detached)).windows).toEqual(detached.windows);
});

it('zemin ve kapı boyutlarını doğrular ve açık kapıyı kayda taşır', () => {
  const project = addArchitecture(addArchitecture(newProject(), 'floors', null), 'doors', null);
  expect(() => editArchitecture(project, { kind: 'floors', index: 0 },
    { x: 0, y: 0, z: 0, w: .05, d: 3 }, true)).toThrow();
  const changed = editArchitecture(project, { kind: 'doors', index: 0 },
    { x: 1, y: 2, len: 1.1, closed: 0, open: 90, isOpen: 1 }, false);
  expect(parseProject(serializeProject(changed)).doors[0]).toMatchObject({ len: 1.1, isOpen: true });
});
