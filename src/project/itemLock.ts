import type { Selection } from './architecture';
import type { Project } from './schema';

export function isItemLocked(project: Project, id: Selection) {
  const item = id === null ? undefined : typeof id === 'number'
    ? project.objects.find(object => object.id === id) : project[id.kind][id.index];
  return item?.locked === true;
}

export function toggleItemLock(project: Project, id: Selection) {
  if (id === null) return project;
  const locked = !isItemLocked(project, id);
  if (typeof id === 'number') {
    if (!project.objects.some(item => item.id === id)) return project;
    return { ...project, objects: project.objects.map(item => item.id === id ? { ...item, locked } : item) };
  }
  const items = project[id.kind];
  if (!items[id.index]) return project;
  return { ...project, [id.kind]: items.map((item, index) => index === id.index ? { ...item, locked } : item) };
}
