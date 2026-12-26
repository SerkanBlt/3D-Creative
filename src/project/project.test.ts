import { describe, expect, it } from 'vitest';
import sample from '../../tests/fixtures/sentetik-plan.json';
import { createEditor, editFurniture, updateEditor } from './editor';
import { migrateProject, newProject, parseProject, serializeProject } from './project';

describe('V6.8 proje geçişi', () => {
  it('sentetik V4 kaydını ve iç içe pencere verisini korur', () => {
    const project = migrateProject(sample);
    expect(project).toMatchObject({
      version: 7, format: 'daire-project', units: 'm',
      view: { is2D: true, dims: true, panX: sample.view.panX },
    });
    expect(project.objects).toHaveLength(1);
    expect(project.walls).toHaveLength(2);
    expect(project.floors).toHaveLength(1);
    expect(project.windows).toHaveLength(1);
    expect(project.doors).toHaveLength(1);
    expect(project.windows[0]).toMatchObject(sample.windows[0]);
    expect(project.labels).toEqual(sample.labels);
    expect(parseProject(serializeProject(project))).toEqual(project);
  });

  it.each([1, 2, 3])('şema %i için eski mimari varsayılanlarını tamamlar', version => {
    const project = migrateProject({ version, objects: [], windows: [{ id: 'win0', hidden: true }] });
    expect(project.floors).toHaveLength(10);
    expect(project.windows).toHaveLength(5);
    expect(project.windows[0]).toMatchObject({ id: 'win0', hidden: true });
    expect(project.labels.length).toBeGreaterThan(0);
    expect(project.objects).toEqual([]);
  });

  it('V4 boş listelerini korur', () => {
    const project = migrateProject({
      version: 4, objects: [], walls: [], floors: [], labels: [], windows: [], doors: [],
    });
    expect(project).toMatchObject({ floors: [], walls: [], windows: [], doors: [], labels: [] });
  });

  it('duvara bağlı pencerenin konumunu ana duvardan türetir', () => {
    const project = migrateProject({
      version: 4, objects: [], walls: [{ id: -1, x: 1, y: 3, w: .2, d: 4 }],
      windows: [{ id: 'win-new-1', hostId: -1, offset: 3, width: 2, sill: .8, height: 1 }],
    });
    expect(project.windows[0]).toMatchObject({ x: 1, y: 5, w: .2, d: 2, hostId: -1 });
  });

  it('BOM içeren JSON dosyalarını açar', () => {
    expect(parseProject('\uFEFF' + serializeProject(newProject())).version).toBe(7);
  });

  it.each([
    { version: 8, objects: [] },
    { version: 4, objects: [...sample.objects, sample.objects[0]] },
    { version: 4, objects: [{ ...sample.objects[0], w: Infinity }] },
    { version: 4, objects: [], floors: null, windows: {} },
    { format: 'daire-flight', version: 1, initial: sample },
    { format: 'daire-project', version: 7, units: 'cm' },
  ])('uyumsuz veya bozuk projeyi reddeder (%#)', payload => {
    expect(() => migrateProject(payload)).toThrow();
  });
});


it('ince eşyaları kaydeder ve yeniden açar', () => {
  // The built-in tablet is 1.8 cm thick.
  const { project } = updateEditor(createEditor(newProject()), { type: 'add', model: 'tablet' }).current;
  const item = project.objects[0];
  expect(item.h).toBeLessThan(.05);
  expect(parseProject(serializeProject(project)).objects[0].h).toBe(item.h);
  const thin = editFurniture(project, item.id, { ...item, h: .003 }, false);
  expect(thin.objects[0].h).toBe(.003);
  expect(() => editFurniture(project, item.id, { ...item, h: 0 }, false)).toThrow('0,001–10 m');
});
