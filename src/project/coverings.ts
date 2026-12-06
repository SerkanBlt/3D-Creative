import type { ArchitectureKind, Selection } from './architecture';
import { floorMaterials, readFloorVariant } from './materials';
import type { Project } from './schema';

export type CoveringKind = ArchitectureKind | 'objects';

export const coverings: Record<CoveringKind, Record<string, string>> = {
  objects: { smooth: 'Düz', fabric: 'Kumaş', leather: 'Deri', wood: 'Ahşap', metal: 'Metal' },
  walls: { smooth: 'Boya', plaster: 'Sıva', brick: 'Tuğla', concrete: 'Beton' },
  floors: Object.fromEntries(Object.entries(floorMaterials).map(([key, material]) => [key, material.label])),
  doors: { smooth: 'Düz', wood: 'Ahşap damar', lacquer: 'Lake', metal: 'Metal' },
  windows: { clear: 'Şeffaf cam', tinted: 'Renkli cam', frosted: 'Buzlu cam' },
};

export function applyCovering(project: Project, selection: Selection, value?: string): Project {
  if (selection === null || value === undefined) return project;
  const kind = typeof selection === 'number' ? 'objects' : selection.kind;
  if (!Object.hasOwn(coverings[kind], value)) return project;
  if (typeof selection === 'number') {
    const item = project.objects.find(object => object.id === selection);
    if (!item || (item.covering ?? 'smooth') === value) return project;
    return { ...project, objects: project.objects.map(object => object.id === selection ? { ...object, covering: value } : object) };
  }
  const { index } = selection;
  const replace = <T extends { covering?: string }>(items: T[], fallback: string) => {
    const item = items[index];
    return !item || (item.covering ?? fallback) === value ? items
      : items.map((entry, i) => i === index ? { ...entry, covering: value } : entry);
  };
  switch (selection.kind) {
    case 'walls': {
      const walls = replace(project.walls, 'smooth');
      return walls === project.walls ? project : { ...project, walls };
    }
    case 'doors': {
      const doors = replace(project.doors, 'smooth');
      return doors === project.doors ? project : { ...project, doors };
    }
    case 'windows': {
      const windows = replace(project.windows, 'clear');
      return windows === project.windows ? project : { ...project, windows };
    }
    case 'floors': {
      const floor = project.floors[index];
      return !floor || floor.surface === value ? project
        : { ...project, floors: project.floors.map((item, i) => i === index ? { ...item, surface: value, surfaceVariant: readFloorVariant(value, item.surfaceVariant) } : item) };
    }
  }
}
