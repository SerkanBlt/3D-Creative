import { isMaterialColor, readFloorVariant } from './materials';
import type { Floor, Project } from './schema';

export const floorShapes = {
  rectangle: 'Dikdörtgen',
  ellipse: 'Yuvarlak / Oval',
  semicircle: 'Yarım daire',
  lShape: 'L biçimi',
} as const;

export type FloorShape = keyof typeof floorShapes;

export function readFloorShape(value: unknown): FloorShape | undefined {
  return typeof value === 'string' && Object.hasOwn(floorShapes, value) ? value as FloorShape : undefined;
}

export function floorContains(floor: Floor, x: number, y: number) {
  const u = (x - floor.x) / floor.w;
  const v = (y - floor.y) / floor.d;
  if (u < 0 || u > 1 || v < 0 || v > 1) return false;
  if (floor.shape === 'ellipse') return ((u - .5) * 2) ** 2 + ((v - .5) * 2) ** 2 <= 1;
  if (floor.shape === 'semicircle') return ((u - .5) * 2) ** 2 + v ** 2 <= 1;
  if (floor.shape === 'lShape') return u <= .5 || v <= .5;
  return true;
}

export function editFloorAppearance(project: Project, index: number, {
  color, variant,
}: { color?: string | null; variant?: string }) {
  const floor = project.floors[index];
  if (!floor) return project;
  if (typeof color === 'string' && !isMaterialColor(color)) throw new Error('Geçerli bir zemin rengi seçin.');
  const nextColor = color === undefined ? floor.color : color ?? undefined;
  const surfaceVariant = readFloorVariant(floor.surface, variant ?? floor.surfaceVariant);
  if (nextColor === floor.color && surfaceVariant === floor.surfaceVariant) return project;
  const floors = project.floors.map((item, i) => i === index ? { ...item, color: nextColor, surfaceVariant } : item);
  return { ...project, floors };
}
