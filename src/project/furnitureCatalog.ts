export const furnitureCatalog = {
  sofa: { label: 'Koltuk', w: 2.05, d: .86, h: .88, color: '#537764' },
  table: { label: 'Masa', w: 1.45, d: .8, h: .75, color: '#a27950' },
  chair: { label: 'Sandalye', w: .48, d: .55, h: .88, color: '#68818a' },
  bed: { label: 'Yatak', w: 1.6, d: 2.05, h: .95, color: '#8b778e' },
  cabinet: { label: 'Dolap', w: 1.2, d: .54, h: 1.95, color: '#9b8266' },
} as const;

export type FurnitureModel = keyof typeof furnitureCatalog;

export function isFurnitureModel(value: unknown): value is FurnitureModel {
  return typeof value === 'string' && Object.hasOwn(furnitureCatalog, value);
}
