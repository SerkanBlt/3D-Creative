import { expect, it } from 'vitest';
import { addArchitecture } from './architecture';
import { createEditor, updateEditor } from './editor';
import { alignedPlacement, moveSelection } from './movement';
import { applyFurnitureOptions, toggleOpening } from './openingState';
import { newProject, parseProject, serializeProject } from './project';

it('Cling hizalamasını kenara uygular; Snap tek başına 5 cm ızgarayı kullanır', () => {
  const added = updateEditor(createEditor(newProject()), { type: 'add' });
  const project = { ...added.current.project, walls: [{ id: -1, x: 2.03, y: -2, w: .15, d: 4, z: 0 }] };
  const raw = { x: 1.47, y: 0 };
  expect(alignedPlacement(project, 1, raw, true, false).delta.x).toBe(1.45);
  const result = alignedPlacement(project, 1, raw, true, true);
  expect(result.delta.x).toBeCloseTo(1.53);
  expect(result.guide?.x).toBe(2.03);
  expect(moveSelection(project, 1, raw, true, true).objects[0].x).toBeCloseTo(1.53);
});

it('dolap kapı sayısını, yatak ölçüsünü ve sürgülü kapı durumunu saklar', () => {
  const cabinet = updateEditor(createEditor(newProject()), { type: 'add', model: 'cabinet' });
  const bed = updateEditor(cabinet, { type: 'add', model: 'bed' });
  const project = addArchitecture(bed.current.project, 'doors', null);
  const options = applyFurnitureOptions(applyFurnitureOptions(project, 1, { cabinetDoors: 3 }), 2, { bedSize: 'single' });
  const opened = toggleOpening(toggleOpening(options, 1), { kind: 'doors', index: 0 });
  const saved = parseProject(serializeProject(opened));
  expect(saved.objects[0]).toMatchObject({ cabinetDoors: 3, cabinetOpen: true });
  expect(saved.objects[1]).toMatchObject({ bedSize: 'single', w: .9 });
  expect(saved.doors[0]).toMatchObject({ motion: 'sliding', isOpen: true });
});
